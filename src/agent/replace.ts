import { stopNodeOnPort } from '@/lib/jarvis/computer';
import { PORT } from './guard';

/** Stops the Jarvis agent that holds the port. False when another program holds it. */
export const stopOlderAgent = () => stopNodeOnPort(PORT, 'jarvis-agent\\.cjs');
