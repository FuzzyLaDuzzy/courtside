plugins {
    java
    `java-test-fixtures`
    jacoco
    id("org.springframework.boot") version "4.2.1"
    id("io.spring.dependency-management") version "1.1.7"
}

group = "app.courtside"
version = "0.1.0"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(25)
    }
}

repositories {
    mavenCentral()
}

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-restclient")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("com.github.ben-manes.caffeine:caffeine")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-ui:3.3.0")

    // The stand-in for ESPN: used by the tests and by contract/compare.py.
    testFixturesApi("org.wiremock:wiremock-standalone:3.13.3")
    testFixturesImplementation("tools.jackson.core:jackson-databind")

    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-restclient-test")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.bootJar {
    archiveFileName = "courtside.jar"
}

tasks.test {
    useJUnitPlatform()
    // Recorded ESPN responses and the JSON the Python mappers make of them, shared with the other backend.
    inputs.dir("../backend/tests/fixtures").withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir("../frontend/src/espn/golden").withPathSensitivity(PathSensitivity.RELATIVE)
    finalizedBy(tasks.jacocoTestReport)
}

// What the tests run through: build/reports/jacoco/test/html/index.html
tasks.jacocoTestReport {
    dependsOn(tasks.test)
    reports.csv.required = true // CI makes a table of it
}

// Lets contract/compare.py start the recorded ESPN without Gradle: java @build/fake-espn.args <port>
tasks.register("fakeEspnArgs") {
    val classpath = sourceSets.testFixtures.get().runtimeClasspath
    val file = layout.buildDirectory.file("fake-espn.args")
    inputs.files(classpath)
    outputs.file(file)
    doLast {
        val path = classpath.asPath.replace('\\', '/')
        file.get().asFile.writeText("-cp \"$path\" app.courtside.FakeEspn")
    }
}
