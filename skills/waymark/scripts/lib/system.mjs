// Waymark · the system it runs on, in words for the person: `waymark doctor` says it, with what is its own there (docs/adr/0117).
import os from 'node:os';

// → 'windows' | 'macos' | 'wsl' | 'linux'
export const systemOf = ({ env = process.env, platform = process.platform, release = os.release() } = {}) => (platform === 'win32' ? 'windows' : platform === 'darwin' ? 'macos' : env.WSL_DISTRO_NAME || /microsoft/i.test(release) ? 'wsl' : 'linux');
const OWN = {
  windows: ['Windows. La imagen pegada en Claude Code se ve con: waymark thumbnail on', 'Windows. The image pasted in Claude Code is seen with: waymark thumbnail on'],
  macos: ['macOS. Las apps abiertas desde el Dock toman el PATH del perfil de tu terminal', 'macOS. Apps opened from the Dock take the PATH from the profile of your shell'],
  wsl: ['Linux (WSL). Es una instalación aparte de la de Windows, con su propio Node', 'Linux (WSL). It is another install than the one in Windows, with its own Node'],
  linux: ['Linux', 'Linux'],
};
export const systemLine = (es, o) => `${es ? 'Sistema' : 'System'}: ${OWN[systemOf(o)][es ? 0 : 1]}`;
