/** On GitHub, puts an error where anybody can read it: on the page of the run, without signing in. */
export function tell(where, error) {
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=${where}::${String(error?.stack ?? error).slice(0, 1500).replace(/%/g, "%25").replace(/\r?\n/g, "%0A")}`);
}
