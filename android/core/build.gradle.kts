import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

// The money maths, and nothing else. No Android, no Firebase, no clock except
// as a default argument, so the golden fixtures run as a plain JVM test with
// no emulator and no device.
//
// No `jvmToolchain`: this machine has JBR 25 and Homebrew 27 and no 17, and a
// toolchain Gradle has to download is a worse dependency than a target
// version. Java 17 bytecode, which is what the Android app can consume,
// compiled by whichever newer JDK is running Gradle.
java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

/**
 * The golden fixtures are read straight from the web client's `fixtures/`
 * directory, two levels up, rather than copied in.
 *
 * That is the whole reason the Android client lives in this repo. They are the
 * contract between the clients, and a contract that exists as two files drifts
 * the first time someone regenerates one and forgets the other. One file, one
 * commit, both clients.
 */
val sharedFixtures = rootProject.layout.projectDirectory.dir("../fixtures")

tasks.named<ProcessResources>("processTestResources") {
    from(sharedFixtures) { into("fixtures") }
}

tasks.named<Test>("test") {
    // Re-run when the contract changes, not just when Kotlin does.
    inputs.dir(sharedFixtures).withPropertyName("sharedFixtures")
    doFirst {
        require(sharedFixtures.asFile.isDirectory) {
            "No fixtures at ${sharedFixtures.asFile}. The Android client expects " +
                "to sit inside the web repo; run `npm run fixtures` there."
        }
    }
}

dependencies {
    implementation(libs.kotlinx.serialization.json)
    testImplementation(libs.kotlinx.serialization.json)
    testImplementation(libs.kotlin.test.junit5)
    testRuntimeOnly(libs.junit.platform.launcher)
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    testLogging { events("failed", "skipped") }
}
