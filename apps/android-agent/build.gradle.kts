plugins { kotlin("jvm") version "2.3.0" }

repositories { mavenCentral() }

dependencies {
    implementation("org.json:json:20240303")
    testImplementation(kotlin("test"))
}

kotlin { jvmToolchain(17) }

tasks.register<JavaExec>("syntheticTest") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.SyntheticTestsKt")
}

tasks.register<JavaExec>("storageWave2Benchmark") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.StorageWave2BenchmarkKt")
    maxHeapSize = providers.gradleProperty("w2Heap").orNull ?: "512m"
    val sizes = providers.gradleProperty("w2Sizes").orNull
    if (providers.gradleProperty("w2Mix").orNull == "true") args("mixed")
    if (sizes != null) args(sizes.split(","))
}

tasks.register<JavaExec>("storageWave2MigrationMatrix") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.StorageWave2MigrationMatrixKt")
    maxHeapSize = "512m"
}

tasks.register<JavaExec>("corporateContinuityTest") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.CorporateContinuityTestsKt")
}

tasks.register<JavaExec>("storagePauseTest") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.StoragePauseTestsKt")
}

tasks.register<JavaExec>("movementFilterTest") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.MovementFilterTestsKt")
}

tasks.register<JavaExec>("transmissionJitterTest") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.TransmissionJitterTestsKt")
}

tasks.register<JavaExec>("compactWireTest") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.CompactWireTestsKt")
}

tasks.register<JavaExec>("adaptiveStorageBenchmark") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.AdaptiveStorageBenchmarkKt")
    maxHeapSize = "512m"
}

tasks.register<JavaExec>("combinedAliveWireTest") {
    dependsOn(tasks.named("testClasses"))
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.geops.agent.CombinedAliveWireTestsKt")
}
