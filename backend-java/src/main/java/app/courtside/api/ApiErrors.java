package app.courtside.api;

import app.courtside.ai.AiException;
import app.courtside.ai.AiUnavailableException;
import app.courtside.alerts.AlertsException;
import app.courtside.alerts.AlertsUnavailableException;
import app.courtside.provider.NotFoundException;
import app.courtside.provider.UpstreamUnavailableException;
import app.courtside.support.RateLimitedException;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.lang.reflect.RecordComponent;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import org.hibernate.validator.constraints.CodePointLength;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.TypeMismatchException;
import org.springframework.context.MessageSourceResolvable;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.method.ParameterValidationResult;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.exc.InvalidFormatException;
import tools.jackson.databind.exc.MismatchedInputException;

/** Errors in FastAPI's shape, {"detail": ...}, which the web app reads. */
@RestControllerAdvice
class ApiErrors extends ResponseEntityExceptionHandler {

    /** @param detail a message, or the list of {@link Problem}s of an invalid request */
    record ErrorBody(Object detail) {}

    /** @param loc where the value came from: ["query", "date"] */
    record Problem(
            String type,
            List<String> loc,
            String msg,
            @Nullable Object input,
            @JsonInclude(JsonInclude.Include.NON_NULL) @Nullable Map<String, Object> ctx) {}

    private static final Problem NOT_AN_OBJECT = new Problem(
            "model_attributes_type",
            List.of("body"),
            "Input should be a valid dictionary or object to extract fields from",
            null,
            null);

    @ExceptionHandler
    @ResponseStatus(HttpStatus.NOT_FOUND)
    ErrorBody notFound(NotFoundException e) {
        return new ErrorBody("Not found");
    }

    @ExceptionHandler
    @ResponseStatus(HttpStatus.BAD_GATEWAY)
    ErrorBody upstreamDown(UpstreamUnavailableException e) {
        return new ErrorBody("The data provider is unavailable right now");
    }

    @ExceptionHandler
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    ErrorBody noModel(AiUnavailableException e) {
        return new ErrorBody(e.getMessage());
    }

    @ExceptionHandler
    @ResponseStatus(HttpStatus.BAD_GATEWAY)
    ErrorBody modelFailed(AiException e) {
        return new ErrorBody(e.getMessage());
    }

    @ExceptionHandler
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    ErrorBody noAlerts(AlertsUnavailableException e) {
        return new ErrorBody(e.getMessage());
    }

    @ExceptionHandler
    @ResponseStatus(HttpStatus.BAD_GATEWAY)
    ErrorBody alertsFailed(AlertsException e) {
        logger.warn("Game alerts: a bell was not changed (" + e.getMessage() + ")");
        return new ErrorBody("Alerts are unavailable right now");
    }

    @ExceptionHandler
    ResponseEntity<ErrorBody> tooMany(RateLimitedException e) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(e.retryAfterSeconds()))
                .body(new ErrorBody(e.getMessage()));
    }

    /** Invalid parameters are a 422, not Spring's 400. */
    @Override
    protected ResponseEntity<Object> handleHandlerMethodValidationException(
            HandlerMethodValidationException e, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return invalid(headers, e.getParameterValidationResults().stream()
                .flatMap(result -> result.getResolvableErrors().stream().map(error -> problem(result, error)))
                .toArray(Problem[]::new));
    }

    private static Problem problem(ParameterValidationResult result, MessageSourceResolvable error) {
        return problem(
                location(result.getMethodParameter()),
                result.getArgument(),
                result.unwrap(error, ConstraintViolation.class));
    }

    private static Problem problem(List<String> loc, @Nullable Object value, ConstraintViolation<?> violation) {
        String input = String.valueOf(value); // "null" only for a missing one, which has no input
        return switch (violation.getConstraintDescriptor().getAnnotation()) {
            case NotNull missing -> new Problem("missing", loc, "Field required", null, null);
            case Pattern pattern -> new Problem(
                    "string_pattern_mismatch",
                    loc,
                    "String should match pattern '" + pattern.regexp() + "'",
                    input,
                    Map.of("pattern", pattern.regexp()));
            case Min min -> new Problem(
                    "greater_than_equal",
                    loc,
                    "Input should be greater than or equal to " + min.value(),
                    input,
                    Map.of("ge", min.value()));
            case Max max -> new Problem(
                    "less_than_equal",
                    loc,
                    "Input should be less than or equal to " + max.value(),
                    input,
                    Map.of("le", max.value()));
            case CodePointLength length when input.codePointCount(0, input.length()) < length.min() -> new Problem(
                    "string_too_short",
                    loc,
                    "String should have at least %d characters".formatted(length.min()),
                    input,
                    Map.of("min_length", length.min()));
            case CodePointLength length -> new Problem(
                    "string_too_long",
                    loc,
                    "String should have at most %d characters".formatted(length.max()),
                    input,
                    Map.of("max_length", length.max()));
            default -> new Problem("value_error", loc, violation.getMessage(), input, null);
        };
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException e, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        // They come in any order; they're listed in the body's.
        List<String> fields = Arrays.stream(e.getParameter().getParameterType().getRecordComponents())
                .map(RecordComponent::getName)
                .toList();
        return invalid(headers, e.getFieldErrors().stream()
                .sorted(Comparator.comparingInt(error -> fields.indexOf(error.getField())))
                .map(error -> problem(
                        List.of("body", error.getField()),
                        error.getRejectedValue(),
                        error.unwrap(ConstraintViolation.class)))
                .toArray(Problem[]::new));
    }

    /** A body that is missing, isn't JSON, or has something other than text where text goes. */
    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException e, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return invalid(headers, switch (e.getCause()) {
            case null -> new Problem("missing", List.of("body"), "Field required", null, null);
            case MismatchedInputException wrong when !wrong.getPath().isEmpty() -> wrongType(wrong);
            case MismatchedInputException wrong -> NOT_AN_OBJECT;
            case JacksonException broken -> new Problem(
                    "json_invalid",
                    List.of("body"),
                    "JSON decode error",
                    Map.of(),
                    Map.of("error", broken.getOriginalMessage()));
            default -> new Problem("json_invalid", List.of("body"), "JSON decode error", Map.of(), null);
        });
    }

    /** The only fields that aren't text are true or false. */
    private static Problem wrongType(MismatchedInputException wrong) {
        boolean flag = wrong.getTargetType() == Boolean.class;
        return new Problem(
                flag ? "bool_type" : "string_type",
                List.of("body", wrong.getPath().getFirst().getPropertyName()),
                "Input should be a valid " + (flag ? "boolean" : "string"),
                wrong instanceof InvalidFormatException format ? format.getValue() : null,
                null);
    }

    /** FastAPI doesn't read a body that isn't said to be JSON as such, and then it's not an object. */
    @Override
    protected ResponseEntity<Object> handleHttpMediaTypeNotSupported(
            HttpMediaTypeNotSupportedException e, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return invalid(headers, NOT_AN_OBJECT);
    }

    /** Spring answers HEAD wherever it answers GET, but leaves it out of the list. FastAPI doesn't. */
    @Override
    protected ResponseEntity<Object> handleHttpRequestMethodNotSupported(
            HttpRequestMethodNotSupportedException e, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        var allowed = new TreeSet<>(headers.getAllow());
        if (allowed.contains(HttpMethod.GET)) {
            allowed.add(HttpMethod.HEAD);
            headers.setAllow(allowed);
        }
        return super.handleHttpRequestMethodNotSupported(e, headers, status, request);
    }

    /** The only parameters that aren't text are whole numbers. */
    @Override
    protected ResponseEntity<Object> handleTypeMismatch(
            TypeMismatchException e, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        if (!(e instanceof MethodArgumentTypeMismatchException mismatch)) {
            return super.handleTypeMismatch(e, headers, status, request);
        }
        return invalid(headers, new Problem(
                "int_parsing",
                location(mismatch.getParameter()),
                "Input should be a valid integer, unable to parse string as an integer",
                e.getValue(),
                null));
    }

    private static ResponseEntity<Object> invalid(HttpHeaders headers, Problem... problems) {
        return ResponseEntity.unprocessableContent().headers(headers).body(new ErrorBody(problems));
    }

    private static List<String> location(MethodParameter parameter) {
        var path = parameter.getParameterAnnotation(PathVariable.class);
        return path != null
                ? List.of("path", path.value())
                : List.of("query", String.valueOf(parameter.getParameterName()));
    }

    /** Everything Spring MVC rejects by itself: unknown paths, wrong methods, and our own ResponseStatusExceptions. */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception e, @Nullable Object body, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        String reason = e instanceof ResponseStatusException rejected ? rejected.getReason() : null;
        String detail = reason != null ? reason : HttpStatus.valueOf(status.value()).getReasonPhrase();
        return ResponseEntity.status(status).headers(headers).body(new ErrorBody(detail));
    }
}
