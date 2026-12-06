plugins {
    alias(libs.plugins.android.application)
    // No `kotlin.android` plugin: AGP 9 has built-in Kotlin support and
    // refuses to apply alongside it. The compose compiler plugin is still
    // applied separately.
    alias(libs.plugins.kotlin.compose)
    // Reads app/google-services.json and generates the Firebase config
    // resources. Without it, FirebaseApp.initializeApp finds nothing.
    alias(libs.plugins.google.services)
}

android {
    namespace = "my.kirapoket"
    // 37, because the Compose and AndroidX versions in the catalog refuse to
    // compile against anything older. The build says so plainly if this slips
    // behind the libraries.
    compileSdk = 37
    // Minor SDK versions are a real thing now: the libraries need 37.1 or
    // later, and android-37.2 is what is installed.
    compileSdkMinor = 2

    defaultConfig {
        applicationId = "my.kirapoket"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
    }

    // View model tests run on the JVM: android.util.Log answers with defaults
    // there instead of throwing.
    testOptions { unitTests.isReturnDefaultValues = true }

    // The upload key lives outside the repo (~/.kirapoket/upload.jks), its
    // passwords in ~/.gradle/gradle.properties, so neither can be committed.
    // Without them, `assembleRelease` still builds, unsigned: a clone or CI
    // can check the release compiles without holding the key.
    val upload = listOf(
        "KIRAPOKET_UPLOAD_STORE_FILE",
        "KIRAPOKET_UPLOAD_STORE_PASSWORD",
        "KIRAPOKET_UPLOAD_KEY_ALIAS",
        "KIRAPOKET_UPLOAD_KEY_PASSWORD",
    ).associateWith { providers.gradleProperty(it).orNull }
    signingConfigs {
        if (upload.values.all { it != null }) {
            create("upload") {
                storeFile = file(upload.getValue("KIRAPOKET_UPLOAD_STORE_FILE")!!)
                storePassword = upload["KIRAPOKET_UPLOAD_STORE_PASSWORD"]
                keyAlias = upload["KIRAPOKET_UPLOAD_KEY_ALIAS"]
                keyPassword = upload["KIRAPOKET_UPLOAD_KEY_PASSWORD"]
            }
        }
    }

    buildTypes {
        release {
            // R8: strips unused code and resources, which is most of
            // Firebase and Compose. Rules for what reflection needs are in
            // proguard-rules.pro.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            signingConfig = signingConfigs.findByName("upload")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    // The money maths. The app module holds no arithmetic of its own: that is
    // the whole point of :core being a separate, fixture-tested module.
    implementation(project(":core"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    // The iOS 26 Liquid Glass bars: glass for the tab capsule and add
    // circle, blur for the header once content scrolls under it.
    implementation(libs.haze)
    implementation(libs.haze.blur)
    // The home-screen widget, drawn by the launcher from Compose-like code.
    implementation(libs.glance.appwidget)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    // collectAsStateWithLifecycle: stops collecting when the app is backgrounded.
    implementation(libs.androidx.lifecycle.runtime.compose)

    // Auth. Firebase holds the session; Credential Manager is the UI that
    // gets a Google ID token to hand it.
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.auth)
    implementation(libs.firebase.firestore)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)
    // Turns Firebase's Task API into something a coroutine can await.
    implementation(libs.kotlinx.coroutines.play.services)

    testImplementation(libs.kotlin.test.junit5)
    testImplementation(libs.kotlinx.coroutines.test)
    testRuntimeOnly(libs.junit.platform.launcher)
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
}
