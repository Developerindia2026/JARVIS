import { runPowerShell } from '@/lib/jarvis/computer';
import { PORT } from './guard';

/** Stops the Jarvis agent that holds the port. False when another program holds it. */
export async function stopOlderAgent(): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const { output } = await runPowerShell(
    `$owner=(Get-NetTCPConnection -LocalPort ${PORT} -State Listen | Select-Object -First 1).OwningProcess
$process=Get-CimInstance Win32_Process -Filter "ProcessId=$owner"
if($process.Name -eq 'node.exe' -and $process.CommandLine -match 'jarvis-agent\\.cjs'){Stop-Process -Id $owner -Force;'stopped'}`
  );
  return output.includes('stopped');
}
