export type LicenseCategory =
  | 'Permissive'
  | 'Weak Copyleft'
  | 'Strong Copyleft'
  | 'Source-Available'
  | 'Custom / Other'
  | 'Unspecified';

export interface LicenseProfile {
  spdx: string;
  fullName: string;
  category: LicenseCategory;
  summary: string;
  permissions: string[];
  conditions: string[];
  limitations: string[];
}

const LICENSE_CATALOG: Record<string, LicenseProfile> = {
  mit: {
    spdx: 'MIT',
    fullName: 'MIT License',
    category: 'Permissive',
    summary:
      'Short, permissive license allowing commercial and private use, modification, and redistribution with minimal conditions.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Include copyright & license notice'],
    limitations: ['No liability', 'No warranty'],
  },
  'apache-2.0': {
    spdx: 'Apache-2.0',
    fullName: 'Apache License 2.0',
    category: 'Permissive',
    summary:
      'Permissive license that includes an express grant of patent rights from contributors to users.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Patent grant', 'Private use'],
    conditions: ['Include copyright & license notice', 'State significant changes'],
    limitations: ['No trademark use', 'No liability', 'No warranty'],
  },
  'bsd-2-clause': {
    spdx: 'BSD-2-Clause',
    fullName: 'BSD 2-Clause "Simplified" License',
    category: 'Permissive',
    summary:
      'Permissive license requiring only that source and binary redistributions retain the copyright notice and disclaimer.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Include copyright & license notice'],
    limitations: ['No liability', 'No warranty'],
  },
  'bsd-3-clause': {
    spdx: 'BSD-3-Clause',
    fullName: 'BSD 3-Clause "New" or "Revised" License',
    category: 'Permissive',
    summary:
      'Permissive license similar to BSD 2-Clause, adding a clause prohibiting use of contributor names for endorsement.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Include copyright & license notice'],
    limitations: ['No endorsement use', 'No liability', 'No warranty'],
  },
  isc: {
    spdx: 'ISC',
    fullName: 'ISC License',
    category: 'Permissive',
    summary:
      'Functionally equivalent to the MIT and BSD 2-Clause licenses with simpler, concise legal wording.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Include copyright & license notice'],
    limitations: ['No liability', 'No warranty'],
  },
  unlicense: {
    spdx: 'Unlicense',
    fullName: 'The Unlicense',
    category: 'Permissive',
    summary:
      'Dedicates the work to the public domain with no conditions on reuse, modification, or redistribution.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['None required'],
    limitations: ['No liability', 'No warranty'],
  },
  'cc0-1.0': {
    spdx: 'CC0-1.0',
    fullName: 'Creative Commons Zero v1.0 Universal',
    category: 'Permissive',
    summary:
      'Waives copyright to the fullest extent permitted by law so anyone can use and build upon the work freely.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['None required'],
    limitations: ['No patent or trademark grant', 'No liability', 'No warranty'],
  },
  '0bsd': {
    spdx: '0BSD',
    fullName: 'BSD Zero Clause License',
    category: 'Permissive',
    summary:
      'Public-domain-equivalent permissive license that removes even the requirement to preserve the license notice.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['None required'],
    limitations: ['No liability', 'No warranty'],
  },
  zlib: {
    spdx: 'Zlib',
    fullName: 'zlib License',
    category: 'Permissive',
    summary:
      'Permissive license allowing commercial and closed-source use while forbidding misrepresentation of origin.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Keep notice in source', 'Mark altered source versions'],
    limitations: ['No liability', 'No warranty'],
  },
  'bsl-1.0': {
    spdx: 'BSL-1.0',
    fullName: 'Boost Software License 1.0',
    category: 'Permissive',
    summary:
      'Permissive license requiring license notices on source distributions, but not on compiled binaries.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Include notice in source distributions'],
    limitations: ['No liability', 'No warranty'],
  },
  'mpl-2.0': {
    spdx: 'MPL-2.0',
    fullName: 'Mozilla Public License 2.0',
    category: 'Weak Copyleft',
    summary:
      'File-level weak copyleft license: modified MPL files must remain MPL-2.0, while larger combined works may use another license.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Patent grant', 'Private use'],
    conditions: ['Disclose source of modified MPL files', 'Same license (file-level)', 'Include notice'],
    limitations: ['No trademark use', 'No liability', 'No warranty'],
  },
  'lgpl-2.1': {
    spdx: 'LGPL-2.1',
    fullName: 'GNU Lesser General Public License v2.1',
    category: 'Weak Copyleft',
    summary:
      'Weak copyleft license for libraries: proprietary apps can link to the library, while modifications to the library itself stay LGPL.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Disclose library source', 'Same license (library)', 'Include notice & state changes'],
    limitations: ['No liability', 'No warranty'],
  },
  'lgpl-3.0': {
    spdx: 'LGPL-3.0',
    fullName: 'GNU Lesser General Public License v3.0',
    category: 'Weak Copyleft',
    summary:
      'Weak copyleft license with patent grant allowing linkage from proprietary software while keeping library changes open.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Patent grant', 'Private use'],
    conditions: ['Disclose library source', 'Same license (library)', 'Include notice & state changes'],
    limitations: ['No liability', 'No warranty'],
  },
  'epl-2.0': {
    spdx: 'EPL-2.0',
    fullName: 'Eclipse Public License 2.0',
    category: 'Weak Copyleft',
    summary:
      'Module-level weak copyleft license with patent grants, commonly used in Java and enterprise ecosystems.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Patent grant', 'Private use'],
    conditions: ['Disclose modified module source', 'Same license (module-level)', 'Include notice'],
    limitations: ['No liability', 'No warranty'],
  },
  'gpl-2.0': {
    spdx: 'GPL-2.0',
    fullName: 'GNU General Public License v2.0',
    category: 'Strong Copyleft',
    summary:
      'Strong copyleft license requiring distributed derivative works to release full source code under GPL-2.0.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Disclose source', 'Same license (GPL-2.0)', 'Include notice & state changes'],
    limitations: ['No liability', 'No warranty'],
  },
  'gpl-3.0': {
    spdx: 'GPL-3.0',
    fullName: 'GNU General Public License v3.0',
    category: 'Strong Copyleft',
    summary:
      'Strong copyleft license with express patent rights requiring distributed derivative works to remain open under GPL-3.0.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Patent grant', 'Private use'],
    conditions: ['Disclose source', 'Same license (GPL-3.0)', 'Include notice & state changes'],
    limitations: ['No liability', 'No warranty'],
  },
  'agpl-3.0': {
    spdx: 'AGPL-3.0',
    fullName: 'GNU Affero General Public License v3.0',
    category: 'Strong Copyleft',
    summary:
      'Strongest copyleft license: running a modified version as a network service also triggers source disclosure under AGPL-3.0.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Patent grant', 'Private use'],
    conditions: ['Network use requires source disclosure', 'Same license (AGPL-3.0)', 'State changes'],
    limitations: ['No liability', 'No warranty'],
  },
  'sspl-1.0': {
    spdx: 'SSPL-1.0',
    fullName: 'Server Side Public License v1',
    category: 'Source-Available',
    summary:
      'Source-available license requiring providers offering the software as a commercial service to open-source the entire service stack.',
    permissions: ['Modification', 'Private use', 'Non-competing distribution'],
    conditions: ['Full service stack disclosure if offered as SaaS', 'Include notice'],
    limitations: ['Not OSI-approved open source', 'No warranty'],
  },
  'bsl-1.1': {
    spdx: 'BSL-1.1',
    fullName: 'Business Source License 1.1',
    category: 'Source-Available',
    summary:
      'Source-available license restricting competing production use until a future change date, when it converts to an open-source license.',
    permissions: ['Source inspection', 'Non-production use', 'Modification'],
    conditions: ['Respect production use grant until change date', 'Include notice'],
    limitations: ['Commercial hosting restrictions', 'Not OSI-approved until conversion'],
  },
  'elastic-2.0': {
    spdx: 'Elastic-2.0',
    fullName: 'Elastic License 2.0',
    category: 'Source-Available',
    summary:
      'Source-available license permitting free internal and commercial use except offering the software as a managed service.',
    permissions: ['Internal commercial use', 'Modification', 'Distribution (non-managed)'],
    conditions: ['Include copyright & license notice'],
    limitations: ['No managed-service offering', 'No circumventing license keys', 'No warranty'],
  },
  'cc-by-4.0': {
    spdx: 'CC-BY-4.0',
    fullName: 'Creative Commons Attribution 4.0',
    category: 'Permissive',
    summary:
      'Permissive content and documentation license allowing reuse and adaptation for any purpose with attribution.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Give appropriate credit', 'Indicate changes'],
    limitations: ['No warranty', 'Not recommended for software code'],
  },
  'cc-by-sa-4.0': {
    spdx: 'CC-BY-SA-4.0',
    fullName: 'Creative Commons Attribution-ShareAlike 4.0',
    category: 'Strong Copyleft',
    summary:
      'Share-alike content license requiring adaptations to be distributed under the same license with attribution.',
    permissions: ['Commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Give appropriate credit', 'ShareAlike (same license)'],
    limitations: ['No warranty'],
  },
  'cc-by-nc-4.0': {
    spdx: 'CC-BY-NC-4.0',
    fullName: 'Creative Commons Attribution-NonCommercial 4.0',
    category: 'Source-Available',
    summary:
      'Allows copying, sharing, and adapting the work with attribution strictly for non-commercial purposes.',
    permissions: ['Non-commercial use', 'Modification', 'Distribution', 'Private use'],
    conditions: ['Give appropriate credit', 'Indicate changes'],
    limitations: ['No commercial use', 'No warranty'],
  },
};

const ALIAS_MAP: Record<string, string> = {
  'mit license': 'mit',
  'apache 2.0': 'apache-2.0',
  'apache license 2.0': 'apache-2.0',
  'apache-2': 'apache-2.0',
  'bsd 2-clause': 'bsd-2-clause',
  'bsd 3-clause': 'bsd-3-clause',
  'bsd-3-clause-clear': 'bsd-3-clause',
  'gpl-2.0-only': 'gpl-2.0',
  'gpl-2.0-or-later': 'gpl-2.0',
  'gplv2': 'gpl-2.0',
  'gpl-3.0-only': 'gpl-3.0',
  'gpl-3.0-or-later': 'gpl-3.0',
  'gplv3': 'gpl-3.0',
  'agpl-3.0-only': 'agpl-3.0',
  'agpl-3.0-or-later': 'agpl-3.0',
  'agplv3': 'agpl-3.0',
  'lgpl-2.1-only': 'lgpl-2.1',
  'lgpl-2.1-or-later': 'lgpl-2.1',
  'lgpl-3.0-only': 'lgpl-3.0',
  'lgpl-3.0-or-later': 'lgpl-3.0',
  'mpl 2.0': 'mpl-2.0',
  'mozilla public license 2.0': 'mpl-2.0',
  'the unlicense': 'unlicense',
  'wtfpl': '0bsd',
};

export function resolveLicenseProfile(
  licenseLabel: string,
  spdxId?: string | null,
  fullName?: string | null
): LicenseProfile {
  const candidates = [spdxId, licenseLabel, fullName]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().toLowerCase());

  for (const raw of candidates) {
    if (LICENSE_CATALOG[raw]) {
      return LICENSE_CATALOG[raw];
    }
    const aliased = ALIAS_MAP[raw];
    if (aliased && LICENSE_CATALOG[aliased]) {
      return LICENSE_CATALOG[aliased];
    }
    // Prefix/contains heuristic for common variants (e.g. "Apache-2.0 OR MIT", "GPLv3+")
    if (raw.includes('agpl')) return LICENSE_CATALOG['agpl-3.0'];
    if (raw.includes('lgpl-3') || raw.includes('lgplv3')) return LICENSE_CATALOG['lgpl-3.0'];
    if (raw.includes('lgpl-2') || raw.includes('lgplv2')) return LICENSE_CATALOG['lgpl-2.1'];
    if (raw.includes('gpl-3') || raw.includes('gplv3')) return LICENSE_CATALOG['gpl-3.0'];
    if (raw.includes('gpl-2') || raw.includes('gplv2')) return LICENSE_CATALOG['gpl-2.0'];
    if (raw.includes('apache')) return LICENSE_CATALOG['apache-2.0'];
    if (raw.includes('mpl')) return LICENSE_CATALOG['mpl-2.0'];
    if (raw.includes('bsd-3') || raw.includes('bsd 3')) return LICENSE_CATALOG['bsd-3-clause'];
    if (raw.includes('bsd-2') || raw.includes('bsd 2')) return LICENSE_CATALOG['bsd-2-clause'];
    if (raw.includes('mit')) return LICENSE_CATALOG['mit'];
    if (raw.includes('isc')) return LICENSE_CATALOG['isc'];
    if (raw.includes('unlicense')) return LICENSE_CATALOG['unlicense'];
    if (raw.includes('cc0')) return LICENSE_CATALOG['cc0-1.0'];
    if (raw.includes('sspl')) return LICENSE_CATALOG['sspl-1.0'];
    if (raw.includes('elastic')) return LICENSE_CATALOG['elastic-2.0'];
    if (raw.includes('business source') || raw.includes('bsl-1.1')) {
      return LICENSE_CATALOG['bsl-1.1'];
    }
  }

  const normalized = (spdxId || licenseLabel || '').trim();
  const isUnspecified =
    !normalized ||
    normalized.toLowerCase() === 'not specified' ||
    normalized.toLowerCase() === 'none' ||
    normalized.toLowerCase() === 'unknown';

  if (isUnspecified) {
    return {
      spdx: 'Unspecified',
      fullName: 'No Standard License Detected',
      category: 'Unspecified',
      summary:
        'GitHub did not detect a standard SPDX license file. Without an explicit license, default copyright laws apply.',
      permissions: ['View & fork public repository on GitHub'],
      conditions: ['Check repository README or contact maintainers before reuse'],
      limitations: ['No explicit reuse or commercial rights granted'],
    };
  }

  return {
    spdx: normalized,
    fullName: fullName && fullName !== 'No license detected' ? fullName : normalized,
    category: 'Custom / Other',
    summary:
      'This repository uses a custom, dual, or non-standard license. Review the repository LICENSE file to verify exact terms.',
    permissions: ['Determined by repository LICENSE file'],
    conditions: ['Inspect full license text before commercial or production use'],
    limitations: ['Terms may differ from standard OSI licenses'],
  };
}
