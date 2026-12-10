const key = process.env.DAANVEDA_API_KEY?.trim();

if (!key) {
  console.error('Set DAANVEDA_API_KEY in your local environment or .env.local.');
  process.exitCode = 1;
} else {
  try {
    const response = await fetch('https://api.daanveda.com/v1/fundraising/datasets', {
      headers: { Accept: 'application/json', 'X-API-Key': key },
      redirect: 'error',
      signal: AbortSignal.timeout(12_000)
    });

    if (!response.ok) {
      const hint = response.status === 401 || response.status === 403
        ? ' Check the key and its access to the Data API.'
        : '';
      console.error(`DaanVeda responded with HTTP ${response.status}.${hint}`);
      process.exitCode = 1;
    } else {
      await response.json();
      console.log('DaanVeda accepted the key and returned the fundraising dataset catalogue.');
    }
  } catch (error) {
    const message = error instanceof SyntaxError
      ? 'DaanVeda returned an unexpected response.'
      : 'Could not reach the DaanVeda dataset catalogue over HTTPS.';
    console.error(message);
    process.exitCode = 1;
  }
}
