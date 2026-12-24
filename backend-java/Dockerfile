# Build with the JDK, run with the smaller JRE.
FROM eclipse-temurin:25-jdk AS build
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/root/.gradle sh gradlew --no-daemon bootJar
# The libraries go in a layer of their own: a change in our code only replaces a few hundred KB.
RUN java -Djarmode=tools -jar build/libs/courtside.jar extract --layers --destination /layers

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
COPY --from=build /layers/dependencies/ ./
COPY --from=build /layers/snapshot-dependencies/ ./
COPY --from=build /layers/spring-boot-loader/ ./
COPY --from=build /layers/application/ ./
RUN adduser -D -u 10001 courtside
USER courtside

ENV COURTSIDE_WARM_CACHE=true
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8000/api/health || exit 1

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "courtside.jar"]
