import type { GitHubReleaseAsset } from '../types/store';

export type DetectedOS = 'macos' | 'windows' | 'linux';

export interface InstallSuggestion {
  id: string;
  label: string;
  command: string;
  reason: string;
  source: 'curated' | 'readme' | 'inferred' | 'vcs';
  osTargets: DetectedOS[];
  recommended?: boolean;
}

export interface BuildInstallSuggestionsParams {
  owner: string;
  repo: string;
  os: DetectedOS;
  primaryLanguage?: string | null;
  languages?: Record<string, number>;
  topics?: string[];
  category?: string;
  platforms?: string[];
  readme?: string;
  installHint?: { label: string; command: string };
  latestReleaseAssets?: GitHubReleaseAsset[];
}

export const OS_LABELS: Record<DetectedOS, string> = {
  macos: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
};

export function detectUserOS(): DetectedOS {
  if (typeof navigator === 'undefined') return 'macos';

  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const rawPlatform = (
    nav.userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent ||
    ''
  ).toLowerCase();

  if (rawPlatform.includes('win')) return 'windows';
  if (rawPlatform.includes('mac') || rawPlatform.includes('darwin')) return 'macos';
  if (rawPlatform.includes('linux') || rawPlatform.includes('x11') || rawPlatform.includes('cros')) {
    return 'linux';
  }
  return 'macos';
}

function classifyCommandManager(command: string, fallbackLabel?: string): {
  id: string;
  label: string;
  osTargets: DetectedOS[];
} {
  const lower = command.trim().toLowerCase();
  if (lower.startsWith('brew ')) {
    const isCask = lower.includes('--cask');
    return {
      id: 'brew',
      label: isCask ? 'Homebrew Cask' : 'Homebrew',
      osTargets: isCask ? ['macos'] : ['macos', 'linux'],
    };
  }
  if (lower.startsWith('winget ')) {
    return { id: 'winget', label: 'winget', osTargets: ['windows'] };
  }
  if (lower.startsWith('scoop ')) {
    return { id: 'scoop', label: 'Scoop', osTargets: ['windows'] };
  }
  if (lower.startsWith('choco ')) {
    return { id: 'choco', label: 'Chocolatey', osTargets: ['windows'] };
  }
  if (lower.startsWith('apt ') || lower.startsWith('sudo apt ') || lower.startsWith('sudo apt-get ')) {
    return { id: 'apt', label: 'APT', osTargets: ['linux'] };
  }
  if (lower.startsWith('flatpak ')) {
    return { id: 'flatpak', label: 'Flatpak', osTargets: ['linux'] };
  }
  if (lower.startsWith('snap ') || lower.startsWith('sudo snap ')) {
    return { id: 'snap', label: 'Snap', osTargets: ['linux'] };
  }
  if (lower.startsWith('pacman ') || lower.startsWith('sudo pacman ')) {
    return { id: 'pacman', label: 'Pacman', osTargets: ['linux'] };
  }
  if (lower.startsWith('pnpm ')) {
    return { id: 'pnpm', label: 'pnpm', osTargets: ['macos', 'windows', 'linux'] };
  }
  if (lower.startsWith('bun ')) {
    return { id: 'bun', label: 'Bun', osTargets: ['macos', 'windows', 'linux'] };
  }
  if (lower.startsWith('npm ') || lower.startsWith('npx ')) {
    return {
      id: lower.startsWith('npx ') ? 'npx' : 'npm',
      label: lower.startsWith('npx ') ? 'npx' : 'npm',
      osTargets: ['macos', 'windows', 'linux'],
    };
  }
  if (lower.startsWith('uv ')) {
    return { id: 'uv', label: 'uv', osTargets: ['macos', 'windows', 'linux'] };
  }
  if (lower.startsWith('pip ') || lower.startsWith('pip3 ') || lower.startsWith('pipx ')) {
    return {
      id: lower.startsWith('pipx ') ? 'pipx' : 'pip',
      label: lower.startsWith('pipx ') ? 'pipx' : 'pip',
      osTargets: ['macos', 'windows', 'linux'],
    };
  }
  if (lower.startsWith('cargo ')) {
    return { id: 'cargo', label: 'Cargo', osTargets: ['macos', 'windows', 'linux'] };
  }
  if (lower.startsWith('go install') || lower.startsWith('go get')) {
    return { id: 'go', label: 'Go', osTargets: ['macos', 'windows', 'linux'] };
  }
  if (lower.startsWith('docker ')) {
    return { id: 'docker', label: 'Docker', osTargets: ['macos', 'windows', 'linux'] };
  }
  if (lower.startsWith('flutter ') || lower.startsWith('dart ')) {
    return { id: 'flutter', label: 'Flutter', osTargets: ['macos', 'windows', 'linux'] };
  }
  if (lower.startsWith('composer ')) {
    return { id: 'composer', label: 'Composer', osTargets: ['macos', 'windows', 'linux'] };
  }
  if (lower.startsWith('gem ')) {
    return { id: 'gem', label: 'RubyGems', osTargets: ['macos', 'windows', 'linux'] };
  }
  if (lower.startsWith('gradle') || lower.startsWith('implementation')) {
    return { id: 'gradle', label: 'Gradle', osTargets: ['macos', 'windows', 'linux'] };
  }
  return {
    id: (fallbackLabel || 'custom').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    label: fallbackLabel || 'CLI',
    osTargets: ['macos', 'windows', 'linux'],
  };
}

function sanitizeExtractedCommand(raw: string): string | null {
  const cleaned = raw
    .replace(/^\s*[$>#]\s*/, '')
    .replace(/\s+#.*$/, '')
    .trim();
  if (!cleaned || cleaned.length > 130) return null;
  if (/[;&|`\n\r]/.test(cleaned)) return null;
  if (/<[^>]+>|\{[^}]+\}/.test(cleaned)) return null;
  return cleaned;
}

function extractReadmeCommands(readme: string | undefined): InstallSuggestion[] {
  if (!readme) return [];
  const slice = readme.slice(0, 28000);
  const found = new Map<string, InstallSuggestion>();

  // Extract commands from fenced code blocks first for high precision
  const codeBlockRegex = /```(?:sh|bash|zsh|shell|console|powershell|ps1|cmd|text|)?\r?\n([\s\S]*?)```/gi;
  const linePatterns: RegExp[] = [
    /^\s*(?:[$>#]\s*)?(brew\s+install\s+(?:--cask\s+)?[a-zA-Z0-9@_./:-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(winget\s+install\s+(?:--id(?:=|\s+))?(?:-e\s+)?[a-zA-Z0-9._-]+(?:\s+-e)?)\s*$/,
    /^\s*(?:[$>#]\s*)?(scoop\s+install\s+[a-zA-Z0-9/_.-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(choco\s+install\s+[a-zA-Z0-9._-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?((?:sudo\s+)?apt(?:-get)?\s+install\s+(?:-y\s+)?[a-zA-Z0-9._-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(flatpak\s+install\s+(?:flathub\s+)?[a-zA-Z0-9._-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(npm\s+(?:install|i)\s+(?:(?:-g|-D|--save-dev)\s+)?(?:@[a-zA-Z0-9._-]+\/)?[a-zA-Z0-9._-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(pnpm\s+add\s+(?:(?:-g|-D)\s+)?(?:@[a-zA-Z0-9._-]+\/)?[a-zA-Z0-9._-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(bun\s+add\s+(?:(?:-g|-d)\s+)?(?:@[a-zA-Z0-9._-]+\/)?[a-zA-Z0-9._-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(pip3?\s+install\s+(?:-U\s+)?[a-zA-Z0-9._\[\]-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(uv\s+(?:tool\s+install|pip\s+install|add)\s+[a-zA-Z0-9._\[\]-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(cargo\s+install\s+(?:--locked\s+)?[a-zA-Z0-9._-]+)\s*$/,
    /^\s*(?:[$>#]\s*)?(go\s+install\s+github\.com\/[a-zA-Z0-9._/-]+(?:@[a-zA-Z0-9._-]+)?)\s*$/,
    /^\s*(?:[$>#]\s*)?(docker\s+pull\s+[a-zA-Z0-9._/:-]+)\s*$/,
  ];

  let match: RegExpExecArray | null;
  while ((match = codeBlockRegex.exec(slice)) !== null) {
    const lines = match[1].split(/\r?\n/);
    for (const line of lines) {
      for (const pattern of linePatterns) {
        const hit = line.match(pattern);
        if (!hit?.[1]) continue;
        const cmd = sanitizeExtractedCommand(hit[1]);
        if (!cmd) continue;
        const meta = classifyCommandManager(cmd);
        if (!found.has(meta.id)) {
          found.set(meta.id, {
            id: meta.id,
            label: meta.label,
            command: cmd,
            reason: 'Detected in README',
            source: 'readme',
            osTargets: meta.osTargets,
          });
        }
        break;
      }
    }
  }

  return Array.from(found.values());
}

export function buildInstallSuggestions({
  owner,
  repo,
  os,
  primaryLanguage,
  languages,
  topics = [],
  category,
  platforms = [],
  readme,
  installHint,
  latestReleaseAssets = [],
}: BuildInstallSuggestionsParams): InstallSuggestion[] {
  const byId = new Map<string, InstallSuggestion>();
  const lowerRepo = repo.toLowerCase();
  const lowerTopics = new Set(topics.map((t) => t.toLowerCase()));
  const langLower = (primaryLanguage || '').toLowerCase();
  const langKeys = Object.keys(languages || {}).map((l) => l.toLowerCase());
  const hasLang = (target: string) =>
    langLower === target || langKeys.includes(target);

  const hasMacAsset = latestReleaseAssets.some((a) => /\.(dmg|pkg)$/i.test(a.name));
  const hasWinAsset = latestReleaseAssets.some((a) => /\.(exe|msi|msix)$/i.test(a.name));
  const hasLinuxAsset = latestReleaseAssets.some((a) => /\.(appimage|deb|rpm)$/i.test(a.name));

  const isDesktopApp =
    category === 'Desktop Apps' ||
    category === 'Creative & Media' ||
    hasMacAsset ||
    hasWinAsset ||
    lowerTopics.has('desktop-app') ||
    lowerTopics.has('electron') ||
    lowerTopics.has('tauri');

  const isCliOrTool =
    category === 'CLI & Systems' ||
    category === 'Developer Tools' ||
    category === 'Security & Privacy' ||
    category === 'DevOps & Cloud' ||
    lowerTopics.has('cli') ||
    lowerTopics.has('terminal') ||
    lowerTopics.has('command-line');

  const isSelfHosted =
    category === 'Self-Hosted' ||
    lowerTopics.has('self-hosted') ||
    lowerTopics.has('docker') ||
    lowerTopics.has('docker-compose');

  const isWebOrNodeLib =
    category === 'Web & UI Frameworks' ||
    hasLang('typescript') ||
    hasLang('javascript') ||
    lowerTopics.has('npm') ||
    lowerTopics.has('nodejs') ||
    lowerTopics.has('react') ||
    lowerTopics.has('vue') ||
    lowerTopics.has('svelte');

  const addIfMissing = (suggestion: InstallSuggestion) => {
    if (!byId.has(suggestion.id)) {
      byId.set(suggestion.id, suggestion);
    }
  };

  // 1. Curated verified install hint (highest confidence)
  if (installHint?.command) {
    const meta = classifyCommandManager(installHint.command, installHint.label);
    addIfMissing({
      id: meta.id,
      label: installHint.label || meta.label,
      command: installHint.command,
      reason: `Verified · ${installHint.label || meta.label}`,
      source: 'curated',
      osTargets: meta.osTargets,
    });
  }

  // 2. Real commands extracted directly from the repository README
  for (const readmeCmd of extractReadmeCommands(readme)) {
    addIfMissing(readmeCmd);
  }

  // 3. OS-native intelligent package manager suggestions
  if (os === 'macos' && (isDesktopApp || isCliOrTool || platforms.includes('macos'))) {
    addIfMissing({
      id: 'brew',
      label: isDesktopApp ? 'Homebrew Cask' : 'Homebrew',
      command: isDesktopApp ? `brew install --cask ${lowerRepo}` : `brew install ${lowerRepo}`,
      reason: `Suggested for macOS${category ? ` · ${category}` : ''}`,
      source: 'inferred',
      osTargets: isDesktopApp ? ['macos'] : ['macos', 'linux'],
    });
  }

  if (os === 'windows' && (isDesktopApp || isCliOrTool || platforms.includes('windows'))) {
    const wingetPkg = `${owner}.${repo}`;
    addIfMissing({
      id: 'winget',
      label: 'winget',
      command: `winget install --id ${wingetPkg} -e`,
      reason: `Suggested for Windows${category ? ` · ${category}` : ''}`,
      source: 'inferred',
      osTargets: ['windows'],
    });
  }

  if (os === 'linux' && (isCliOrTool || hasLinuxAsset || platforms.includes('linux'))) {
    if (!byId.has('apt') && !byId.has('flatpak') && !byId.has('brew') && isCliOrTool) {
      addIfMissing({
        id: 'brew',
        label: 'Homebrew',
        command: `brew install ${lowerRepo}`,
        reason: 'Suggested for Linux · Homebrew',
        source: 'inferred',
        osTargets: ['macos', 'linux'],
      });
    }
  }

  // 4. Technology stack suggestions
  if (isWebOrNodeLib && !isDesktopApp && !isSelfHosted) {
    addIfMissing({
      id: 'npm',
      label: 'npm',
      command: `npm install ${lowerRepo}`,
      reason: `Suggested for ${primaryLanguage || 'JavaScript/TypeScript'} stack`,
      source: 'inferred',
      osTargets: ['macos', 'windows', 'linux'],
    });
  }

  if (hasLang('python') && !isDesktopApp) {
    addIfMissing({
      id: 'pip',
      label: 'pip',
      command: `pip install ${lowerRepo}`,
      reason: 'Suggested for Python stack',
      source: 'inferred',
      osTargets: ['macos', 'windows', 'linux'],
    });
  }

  if (hasLang('rust') && !isDesktopApp) {
    addIfMissing({
      id: 'cargo',
      label: 'Cargo',
      command: `cargo install ${lowerRepo}`,
      reason: 'Suggested for Rust stack',
      source: 'inferred',
      osTargets: ['macos', 'windows', 'linux'],
    });
  }

  if (hasLang('go') && !isDesktopApp) {
    addIfMissing({
      id: 'go',
      label: 'Go',
      command: `go install github.com/${owner}/${repo}@latest`,
      reason: 'Suggested for Go stack',
      source: 'inferred',
      osTargets: ['macos', 'windows', 'linux'],
    });
  }

  if (hasLang('dart')) {
    addIfMissing({
      id: 'flutter',
      label: 'Flutter',
      command: `flutter pub add ${lowerRepo}`,
      reason: 'Suggested for Dart / Flutter stack',
      source: 'inferred',
      osTargets: ['macos', 'windows', 'linux'],
    });
  }

  if (hasLang('php') && !isSelfHosted) {
    addIfMissing({
      id: 'composer',
      label: 'Composer',
      command: `composer require ${owner.toLowerCase()}/${lowerRepo}`,
      reason: 'Suggested for PHP stack',
      source: 'inferred',
      osTargets: ['macos', 'windows', 'linux'],
    });
  }

  if (hasLang('ruby')) {
    addIfMissing({
      id: 'gem',
      label: 'RubyGems',
      command: `gem install ${lowerRepo}`,
      reason: 'Suggested for Ruby stack',
      source: 'inferred',
      osTargets: ['macos', 'windows', 'linux'],
    });
  }

  if (isSelfHosted) {
    addIfMissing({
      id: 'docker',
      label: 'Docker',
      command: `docker pull ${owner.toLowerCase()}/${lowerRepo}:latest`,
      reason: 'Suggested for Self-Hosted container deployment',
      source: 'inferred',
      osTargets: ['macos', 'windows', 'linux'],
    });
  }

  // Score and sort candidates for the active OS
  const scoreSuggestion = (item: InstallSuggestion): number => {
    const matchesOs = item.osTargets.includes(os);
    const isOsSpecific = item.osTargets.length === 1;
    let score = 0;

    if (item.source === 'curated') score += 50;
    else if (item.source === 'readme') score += 45;
    else if (item.source === 'inferred') score += 20;

    if (matchesOs) {
      score += 35;
      if (isOsSpecific) score += 12;
      if (os === 'macos' && item.id === 'brew') score += 10;
      if (os === 'windows' && (item.id === 'winget' || item.id === 'scoop' || item.id === 'choco')) {
        score += 12;
      }
      if (os === 'linux' && (item.id === 'apt' || item.id === 'flatpak' || item.id === 'snap' || item.id === 'pacman')) {
        score += 12;
      }
    } else {
      score -= 40;
    }

    return score;
  };

  const ranked = Array.from(byId.values())
    .filter((item) => item.osTargets.includes(os) || item.source === 'curated')
    .sort((a, b) => scoreSuggestion(b) - scoreSuggestion(a))
    .slice(0, 4);

  // Always append universal Git & GitHub CLI clone commands
  ranked.push(
    {
      id: 'git',
      label: 'Git',
      command: `git clone https://github.com/${owner}/${repo}.git`,
      reason: 'Clone source repository directly',
      source: 'vcs',
      osTargets: ['macos', 'windows', 'linux'],
    },
    {
      id: 'gh',
      label: 'GitHub CLI',
      command: `gh repo clone ${owner}/${repo}`,
      reason: 'Clone via GitHub CLI',
      source: 'vcs',
      osTargets: ['macos', 'windows', 'linux'],
    }
  );

  if (ranked.length > 0 && ranked[0].source !== 'vcs') {
    ranked[0] = { ...ranked[0], recommended: true };
  }

  return ranked;
}

export type EnvPresetId = 'docker-compose' | 'homebrew' | 'npm';

export interface EnvironmentInstallerPreset {
  id: EnvPresetId;
  label: string;
  command: string;
  composeYaml?: string;
  sourceLabel: 'Verified' | 'README' | 'Preset';
}

export interface BuildEnvPresetsParams {
  owner: string;
  repo: string;
  defaultBranch?: string;
  category?: string;
  topics?: string[];
  readme?: string;
  installHint?: { label: string; command: string };
  latestReleaseAssets?: GitHubReleaseAsset[];
}

function extractEnvReadmeSnippets(readme: string | undefined): {
  dockerComposeCmd?: string;
  dockerImage?: string;
  brewCmd?: string;
  npmCmd?: string;
} {
  if (!readme) return {};
  const slice = readme.slice(0, 32000);
  let dockerComposeCmd: string | undefined;
  let dockerImage: string | undefined;
  let brewCmd: string | undefined;
  let npmCmd: string | undefined;

  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(slice)) !== null) {
    const lang = (match[1] || '').toLowerCase();
    const block = match[2];
    const lines = block.split(/\r?\n/);

    if (lang === 'yaml' || lang === 'yml') {
      if (!dockerImage && /^\s*services\s*:/m.test(block)) {
        const imgMatch = block.match(/^\s*image\s*:\s*["']?([a-zA-Z0-9._/:-]+)["']?\s*$/m);
        if (imgMatch?.[1] && !/[<>{}$]/.test(imgMatch[1])) {
          dockerImage = imgMatch[1];
        }
      }
      continue;
    }

    for (const line of lines) {
      if (!dockerComposeCmd) {
        const dcMatch = line.match(
          /^\s*(?:[$>#]\s*)?((?:docker\s+compose|docker-compose)\s+(?:-f\s+[a-zA-Z0-9._/-]+\s+)?up(?:\s+(?:-d|--detach|--build)){0,2})\s*$/
        );
        if (dcMatch?.[1]) {
          const clean = sanitizeExtractedCommand(dcMatch[1]);
          if (clean) dockerComposeCmd = clean;
        }
      }

      if (!dockerImage) {
        const pullMatch = line.match(
          /^\s*(?:[$>#]\s*)?docker\s+pull\s+([a-zA-Z0-9._/:-]+)\s*$/
        );
        if (pullMatch?.[1] && !/[<>{}$]/.test(pullMatch[1])) {
          dockerImage = pullMatch[1];
        }
      }

      if (!brewCmd) {
        const brewMatch = line.match(
          /^\s*(?:[$>#]\s*)?(brew\s+install\s+(?:--cask\s+)?[a-zA-Z0-9@_./:-]+)\s*$/
        );
        if (brewMatch?.[1]) {
          const clean = sanitizeExtractedCommand(brewMatch[1]);
          if (clean) brewCmd = clean;
        }
      }

      if (!npmCmd) {
        const npmMatch = line.match(
          /^\s*(?:[$>#]\s*)?((?:npm\s+(?:install|i)\s+(?:(?:-g|-D|--save-dev)\s+)?|npx\s+(?:-y\s+)?)(?:@[a-zA-Z0-9._-]+\/)?[a-zA-Z0-9._-]+(?:@[a-zA-Z0-9._-]+)?)\s*$/
        );
        if (npmMatch?.[1]) {
          const clean = sanitizeExtractedCommand(npmMatch[1]);
          if (clean) npmCmd = clean;
        }
      }
    }
  }

  return { dockerComposeCmd, dockerImage, brewCmd, npmCmd };
}

export function buildEnvironmentInstallerPresets({
  owner,
  repo,
  defaultBranch = 'main',
  category,
  topics = [],
  readme,
  installHint,
  latestReleaseAssets = [],
}: BuildEnvPresetsParams): EnvironmentInstallerPreset[] {
  const lowerOwner = owner.toLowerCase();
  const lowerRepo = repo.toLowerCase();
  const serviceName = lowerRepo.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'app';
  const lowerTopics = new Set(topics.map((t) => t.toLowerCase()));

  const hasDesktopAsset = latestReleaseAssets.some((a) => /\.(dmg|pkg|exe|msi|msix)$/i.test(a.name));
  const isDesktopApp =
    category === 'Desktop Apps' ||
    category === 'Creative & Media' ||
    hasDesktopAsset ||
    lowerTopics.has('desktop-app') ||
    lowerTopics.has('electron') ||
    lowerTopics.has('tauri');

  const isCliOrTool =
    category === 'CLI & Systems' ||
    category === 'Developer Tools' ||
    category === 'Security & Privacy' ||
    category === 'DevOps & Cloud' ||
    lowerTopics.has('cli') ||
    lowerTopics.has('terminal') ||
    lowerTopics.has('command-line');

  const hintCmd = installHint?.command?.trim() || '';
  const hintLower = hintCmd.toLowerCase();
  const readmeExtracted = extractEnvReadmeSnippets(readme);

  // 1. Docker Compose preset
  let dockerImage = readmeExtracted.dockerImage;
  if (!dockerImage && hintLower.startsWith('docker pull ')) {
    const candidate = hintCmd.slice('docker pull '.length).trim().split(/\s+/)[0];
    if (candidate && !/[<>{}$]/.test(candidate)) {
      dockerImage = candidate;
    }
  }
  const resolvedImage = dockerImage || `ghcr.io/${lowerOwner}/${lowerRepo}:latest`;
  const composeYaml = [
    'services:',
    `  ${serviceName}:`,
    `    image: ${resolvedImage}`,
    `    container_name: ${serviceName}`,
    '    restart: unless-stopped',
  ].join('\n');

  let dockerCommand = `curl -fsSL https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/docker-compose.yml -o compose.yml && docker compose up -d`;
  let dockerSource: 'Verified' | 'README' | 'Preset' = dockerImage ? 'README' : 'Preset';
  if (hintLower.startsWith('docker compose') || hintLower.startsWith('docker-compose')) {
    dockerCommand = hintCmd;
    dockerSource = 'Verified';
  } else if (readmeExtracted.dockerComposeCmd) {
    dockerCommand = readmeExtracted.dockerComposeCmd;
    dockerSource = 'README';
  }

  // 2. Homebrew preset
  let brewCommand = isDesktopApp
    ? `brew install --cask ${lowerRepo}`
    : `brew install ${lowerRepo}`;
  let brewSource: 'Verified' | 'README' | 'Preset' = 'Preset';
  if (hintLower.startsWith('brew ')) {
    brewCommand = hintCmd;
    brewSource = 'Verified';
  } else if (readmeExtracted.brewCmd) {
    brewCommand = readmeExtracted.brewCmd;
    brewSource = 'README';
  }

  // 3. npm preset
  let npmCommand = isCliOrTool ? `npm install -g ${lowerRepo}` : `npm install ${lowerRepo}`;
  let npmSource: 'Verified' | 'README' | 'Preset' = 'Preset';
  if (hintLower.startsWith('npm ') || hintLower.startsWith('npx ')) {
    npmCommand = hintCmd;
    npmSource = 'Verified';
  } else if (readmeExtracted.npmCmd) {
    npmCommand = readmeExtracted.npmCmd;
    npmSource = 'README';
  }

  return [
    {
      id: 'docker-compose',
      label: 'Docker Compose',
      command: dockerCommand,
      composeYaml,
      sourceLabel: dockerSource,
    },
    {
      id: 'homebrew',
      label: 'Homebrew',
      command: brewCommand,
      sourceLabel: brewSource,
    },
    {
      id: 'npm',
      label: 'npm',
      command: npmCommand,
      sourceLabel: npmSource,
    },
  ];
}

