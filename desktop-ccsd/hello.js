// Windows Hello (fingerprint, face or PIN) through the system's own dialog. Anything but a clear "Verified" keeps the app locked.
const { execFile } = require('child_process');
const AWAIT = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
$m = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Wait($op, $type) { $t = $m.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
`;
const ps = (code) => new Promise((res) => {
  if (process.platform !== 'win32') return res('');
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`$ProgressPreference='SilentlyContinue'\n${AWAIT}${code}`, 'utf16le').toString('base64')], { windowsHide: true, timeout: 120000 }, (_e, out) => res(String(out ?? '').trim()));
});
const state = () => ps('Wait ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])');
module.exports = {
  state,
  ready: async () => (await state()) === 'Available',
  verify: async (title) => (await ps(`Wait ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('${String(title).replace(/[^\p{L}\p{N} .]/gu, '').slice(0, 80)}')) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])`)) === 'Verified',
};
