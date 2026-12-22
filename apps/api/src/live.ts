const response = await fetch('http://127.0.0.1:3000/api/health/live', {
  redirect: 'error',
  signal: AbortSignal.timeout(3000)
});
if (response.status !== 200) {
  process.exitCode = 1;
}
