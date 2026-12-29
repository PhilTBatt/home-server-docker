plugins {
    id("com.android.application")
}

android {
    namespace = "home.hub.app"
    compileSdk = 37

    defaultConfig {
        applicationId = "home.hub.app"
        minSdk = 34
        targetSdk = 36
        versionCode = 1
        versionName = "1"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    testImplementation("androidx.test.ext:junit:1.3.0")
}

val checkHubRoot = tasks.register("checkHubRoot") {
    val certificate = layout.projectDirectory.file("src/main/res/raw/hub_root.crt").asFile
    doLast {
        val words = if (certificate.exists()) certificate.readText() else ""
        if ("PRIVATE KEY" in words) throw GradleException("hub_root.crt holds a private key. Delete it and copy only Caddy's root.crt.")
        if ("BEGIN CERTIFICATE" !in words) throw GradleException("Caddy's root certificate is missing. Copy the server's caddy/root.crt to android/app/src/main/res/raw/hub_root.crt and build again.")
    }
}

tasks.matching { it.name == "preBuild" }.configureEach { dependsOn(checkHubRoot) }
