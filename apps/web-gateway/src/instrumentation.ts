export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { initializeTelemetry } = await import("@atelier/config/instrumentation");
    await initializeTelemetry("web-gateway");
  }
}
