package app.courtside.api;

import app.courtside.provider.NotFoundException;
import app.courtside.provider.UpstreamUnavailableException;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.context.MessageSourceResolvable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.method.ParameterValidationResult;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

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

    /** Invalid parameters are a 422, not Spring's 400. */
    @Override
    protected ResponseEntity<Object> handleHandlerMethodValidationException(
            HandlerMethodValidationException e, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        List<Problem> problems = e.getParameterValidationResults().stream()
                .flatMap(result -> result.getResolvableErrors().stream().map(error -> problem(result, error)))
                .toList();
        return ResponseEntity.unprocessableContent().headers(headers).body(new ErrorBody(problems));
    }

    private static Problem problem(ParameterValidationResult result, MessageSourceResolvable error) {
        var parameter = result.getMethodParameter();
        var path = parameter.getParameterAnnotation(PathVariable.class);
        List<String> loc =
                path != null ? List.of("path", path.value()) : List.of("query", String.valueOf(parameter.getParameterName()));
        var constraint = result.unwrap(error, ConstraintViolation.class).getConstraintDescriptor().getAnnotation();
        if (constraint instanceof Pattern pattern) {
            return new Problem(
                    "string_pattern_mismatch",
                    loc,
                    "String should match pattern '" + pattern.regexp() + "'",
                    result.getArgument(),
                    Map.of("pattern", pattern.regexp()));
        }
        return new Problem("value_error", loc, String.valueOf(error.getDefaultMessage()), result.getArgument(), null);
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
