import { useMemo, useState, type FormEvent, type MouseEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Compass,
  FolderGit2,
  HelpCircle,
  Layers,
  Loader2,
  Lock,
  Mail,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { CURATED_APPS } from '../data/curatedApps';
import { CATEGORY_CATALOG } from '../lib/categories';
import { isPlainLeftClick } from '../lib/profileRoutes';

export function AboutPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <PageHeader
        eyebrow="About GitiHub"
        title="The open-source software storefront built directly on GitHub"
        description="GitiHub transforms raw GitHub repositories into a clean, transparent software discovery platform—complete with verified release assets, repository health signals, curated stacks, and community reviews."
        breadcrumbs={[{ label: 'About' }]}
        onNavigate={onNavigate}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-5">
          <div className="font-mono text-2xl sm:text-3xl font-bold text-[#111318] dark:text-slate-100 tabular-nums">
            {CURATED_APPS.length}+
          </div>
          <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
            Curated open-source applications ready to inspect
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-5">
          <div className="font-mono text-2xl sm:text-3xl font-bold text-[#111318] dark:text-slate-100 tabular-nums">
            {CATEGORY_CATALOG.length}
          </div>
          <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
            Dedicated software categories from AI & Local ML to Self-Hosted
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-5">
          <div className="font-mono text-2xl sm:text-3xl font-bold text-[#111318] dark:text-slate-100">
            100% Direct
          </div>
          <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
            All binary downloads and source archives resolve straight from GitHub Releases
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-7 space-y-3">
          <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] flex items-center justify-center text-[#1D4ED8] dark:text-[#60A5FA]">
            <FolderGit2 className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            Zero Repackaged Binaries
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            GitiHub never mirrors, alters, or wraps third-party installers. Every macOS, Windows,
            Linux, and source download link points directly to the repository&apos;s official GitHub
            Releases endpoint so developers can audit provenance and checksums with confidence.
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-7 space-y-3">
          <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] flex items-center justify-center text-[#1D4ED8] dark:text-[#60A5FA]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            Privacy-First Developer Profiles
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Profiles are private by default. Members decide individually whether to publish their
            profile page, collections, reviews, achievements, or activity statistics—enforced at
            both the application layer and Cloud Firestore security rules.
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-7 space-y-3">
          <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] flex items-center justify-center text-[#1D4ED8] dark:text-[#60A5FA]">
            <Terminal className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            Built for Practical Evaluation
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Compare any two repositories side-by-side, inspect release cadence and dependency files,
            browse open-source alternatives to proprietary tools, and organize software stacks with
            notes, custom tags, and portable JSON backups.
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-7 space-y-3">
          <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] flex items-center justify-center text-[#1D4ED8] dark:text-[#60A5FA]">
            <Sparkles className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            Transparent Community Curation
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            GitiHub rewards substantive open-source contributions—publishing technical reviews,
            curating public collections, and helping peers discover dependable software—through a
            deterministic reputation ledger.
          </p>
        </article>
      </div>

      <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-7 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
          Editorial Independence &amp; How GitiHub Is Funded
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          GitiHub is an independent software discovery platform created for developers and open-source
          enthusiasts. Every curated listing, category guide, and open-source alternative comparison
          is evaluated on active maintenance, licensing clarity, release availability, and practical
          developer utility—never on paid placement.
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          To keep the directory free and accessible without bundling adware or altering downloads,
          GitiHub is supported by non-intrusive web advertising served through Google AdSense.
          GitiHub is independent and is not affiliated with, endorsed by, or sponsored by GitHub,
          Inc. or Microsoft Corporation.
        </p>
      </div>

      <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            Ready to explore or share feedback?
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Browse the directory, explore 14 software categories, or reach out to our team.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/apps"
            onClick={handleLink('/apps')}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
          >
            Browse Apps
            <ArrowRight className="w-4 h-4" />
          </a>
          <a
            href="/contact"
            onClick={handleLink('/contact')}
            className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-[#111318] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 inline-flex items-center gap-2 transition-colors"
          >
            Contact Team
          </a>
        </div>
      </div>
    </section>
  );
}

export function ContactPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('general');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (name.trim().length < 2) {
      setErrorMsg('Please enter your name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 10) {
      setErrorMsg('Please provide at least 10 characters describing your message.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          topic,
          message: message.trim(),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        referenceId?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setErrorMsg(data.error || 'Unable to submit message right now. Please try again.');
        return;
      }
      setReferenceId(data.referenceId || 'GH-RECEIVED');
      setName('');
      setEmail('');
      setMessage('');
    } catch {
      setErrorMsg('Network error while submitting your message. Please check your connection.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <PageHeader
        eyebrow="Contact & Support"
        title="Get in touch with GitiHub"
        description="Report a bug, suggest an open-source repository for curation, request privacy support, or share product feedback."
        breadcrumbs={[{ label: 'Contact' }]}
        onNavigate={onNavigate}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-8">
            {referenceId ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
                      Message received
                    </h2>
                    <p className="mt-1 text-xs text-emerald-800/90 dark:text-emerald-300 leading-relaxed">
                      Thank you for writing to GitiHub. Your inquiry reference ID is{' '}
                      <span className="font-mono font-semibold">{referenceId}</span>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReferenceId(null)}
                  className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-medium text-[#111318] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 p-3.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="contact-name"
                      className="block text-xs font-semibold text-[#111318] dark:text-slate-200 mb-1.5"
                    >
                      Your Name
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      maxLength={80}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ada Lovelace"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="contact-email"
                      className="block text-xs font-semibold text-[#111318] dark:text-slate-200 mb-1.5"
                    >
                      Email Address
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      maxLength={120}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ada@example.com"
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="contact-topic"
                    className="block text-xs font-semibold text-[#111318] dark:text-slate-200 mb-1.5"
                  >
                    Topic
                  </label>
                  <select
                    id="contact-topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                  >
                    <option value="general">General Feedback</option>
                    <option value="listing">Suggest Open-Source App</option>
                    <option value="bug">Report a Bug</option>
                    <option value="security">Security Disclosure</option>
                    <option value="privacy">Privacy & Account Request</option>
                    <option value="policy">Advertising, Licensing & Takedown Request</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="contact-message"
                      className="block text-xs font-semibold text-[#111318] dark:text-slate-200"
                    >
                      Message
                    </label>
                    <span className="font-mono text-[11px] text-slate-400">
                      {message.length}/2000
                    </span>
                  </div>
                  <textarea
                    id="contact-message"
                    required
                    rows={5}
                    maxLength={2000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share details, repository owner/name, or steps to reproduce..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[46px] px-5 py-2.5 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {submitting ? 'Sending...' : 'Send Message'}
                </button>
              </form>
            )}
          </div>
        </div>

        <aside className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6">
            <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
              Looking for quick answers?
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Visit the Help Centre for guides on direct GitHub release installers, Privacy Centre
              controls, JSON library exports, and reputation tiers.
            </p>
            <a
              href="/help"
              onClick={handleLink('/help')}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
            >
              Browse Help Centre & FAQ
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6">
            <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
              Open-Source Repository
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Want to inspect the platform source or file an engineering issue directly on GitHub?
            </p>
            <a
              href="https://github.com/arifroan/GitStore"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
            >
              github.com/arifroan/GitStore
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6">
            <h2 className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />
              Maintainer, Privacy &amp; Policy Requests
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Repository maintainers, copyright holders, and visitors with privacy or advertising
              inquiries can use the form on this page (select{' '}
              <span className="font-medium text-[#111318] dark:text-slate-200">
                Privacy &amp; Account Request
              </span>{' '}
              or{' '}
              <span className="font-medium text-[#111318] dark:text-slate-200">
                Advertising, Licensing &amp; Takedown Request
              </span>
              ). Include the repository URL or page path for fastest handling.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-4 text-xs font-semibold">
              <a
                href="/privacy"
                onClick={handleLink('/privacy')}
                className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
              >
                Privacy &amp; Cookie Policy
              </a>
              <a
                href="/terms"
                onClick={handleLink('/terms')}
                className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
              >
                Terms of Service
              </a>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}

const FAQ_ITEMS: Array<{
  id: string;
  category: string;
  question: string;
  answer: string;
}> = [
  {
    id: 'direct-downloads',
    category: 'Downloads & Releases',
    question: 'Where do application downloads come from?',
    answer:
      'Every installer, binary archive, and source download resolves directly from the project’s official GitHub Releases API. GitiHub never re-hosts, modifies, or bundles third-party executables.',
  },
  {
    id: 'any-github-repo',
    category: 'Downloads & Releases',
    question: 'Can I inspect any public GitHub repository, not just curated apps?',
    answer:
      'Yes. Search in the directory or open /apps/owner/repo (or use Open Any Repo) to inspect live metadata, README documentation, release assets, health indicators, and dependency files for any public GitHub repository.',
  },
  {
    id: 'privacy-default',
    category: 'Profiles & Privacy',
    question: 'Is my profile public automatically after signing in?',
    answer:
      'No. All profiles default to private. You can opt into a public /u/username page inside Settings -> Privacy Centre and toggle visibility independently for your avatar, bio, location, links, collections, reviews, achievements, and statistics.',
  },
  {
    id: 'collections-export',
    category: 'Library & Collections',
    question: 'How do I back up or export my saved library?',
    answer:
      'Open My Saved Apps (/my-apps) or Settings -> Security & Data (/settings/security) to export your saved repositories, tags, notes, collections, and timestamps as a clean JSON file.',
  },
  {
    id: 'reputation-tiers',
    category: 'Reputation & Reviews',
    question: 'How do Explorer, Contributor, Curator, Expert, and Legend levels work?',
    answer:
      'Membership tiers are calculated deterministically from genuine platform contributions such as saving software, organizing public collections, writing reviews, and community upvotes. Thresholds are verified server-side and enforced in Firestore security rules.',
  },
  {
    id: 'account-deletion',
    category: 'Account & Security',
    question: 'How can I delete my GitiHub account data?',
    answer:
      'Visit Settings -> Security & Data (/settings/security), type DELETE in the confirmation field, and confirm. All associated profile documents, saved library items, and collections will be permanently removed.',
  },
  {
    id: 'github-affiliation',
    category: 'Platform & Transparency',
    question: 'Is GitiHub affiliated with GitHub, Inc.?',
    answer:
      'No. GitiHub is an independent open-source software discovery platform that uses the public GitHub REST API to present repository metadata and link directly to official GitHub Releases. GitiHub is not affiliated with, endorsed by, or sponsored by GitHub, Inc.',
  },
  {
    id: 'ads-and-funding',
    category: 'Platform & Transparency',
    question: 'How is GitiHub funded, and how can I manage advertising preferences?',
    answer:
      'GitiHub is free to browse and is supported by web advertising via Google AdSense—never by bundling adware or modifying software downloads. You can review our cookie and advertising disclosures in our Privacy Policy (/privacy) and manage personalized ad settings directly through Google Ads Settings (adssettings.google.com).',
  },
];

export function HelpPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0].id);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [query]);

  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <section className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <PageHeader
        eyebrow="Help Centre"
        title="Frequently Asked Questions"
        description="Find answers about direct GitHub releases, privacy controls, collections, reputation tiers, and account management."
        breadcrumbs={[{ label: 'Help' }]}
        onNavigate={onNavigate}
      />

      <div className="mb-6 relative">
        <Search
          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search help articles (e.g. privacy, downloads, export, tiers)..."
          aria-label="Search help articles"
          className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11151F] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-8 text-center">
          <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
            No help articles match &ldquo;{query}&rdquo;.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Try another keyword or reach out to our team directly.
          </p>
          <a
            href="/contact"
            onClick={handleLink('/contact')}
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
          >
            Contact Support
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  aria-expanded={isOpen}
                  className="w-full min-h-[54px] px-5 py-4 text-left flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div className="text-[11px] font-mono text-[#1D4ED8] dark:text-[#60A5FA]">
                      {item.category}
                    </div>
                    <div className="mt-0.5 text-sm sm:text-base font-semibold text-[#111318] dark:text-slate-100">
                      {item.question}
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 pt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed border-t border-slate-100 dark:border-slate-800/80">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[#111318] dark:text-slate-100">
            Still need assistance?
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Send a note through our contact form and include any relevant repository URL.
          </p>
        </div>
        <a
          href="/contact"
          onClick={handleLink('/contact')}
          className="min-h-[42px] px-4 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shrink-0"
        >
          Contact Support
          <ArrowRight className="w-4 h-4" />
        </a>
      </div>
    </section>
  );
}

export function PrivacyPolicyPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <section className="max-w-[920px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <PageHeader
        eyebrow="Legal · Privacy"
        title="Privacy Policy"
        description="How GitiHub handles authentication, user-controlled public profiles, local storage, and your right to export or delete data."
        breadcrumbs={[{ label: 'Privacy Policy' }]}
        onNavigate={onNavigate}
      />

      <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-8 space-y-6 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
          <Lock className="w-3.5 h-3.5" />
          Last Updated: December 2026
        </div>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            1. Data We Store
          </h2>
          <p>
            You can browse GitiHub without creating an account. Guest bookmarks, collections, and
            theme preferences are stored strictly in your browser&apos;s local storage. When you sign
            in via Firebase Authentication (GitHub or Google), we store your profile metadata, saved
            repositories, custom collections, privacy settings, and published reviews in Cloud
            Firestore under your unique user ID.
          </p>
        </section>

        <section id="advertising-cookies" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            2. Advertising, Cookies &amp; Google AdSense
          </h2>
          <p>
            GitiHub displays third-party advertisements through <strong>Google AdSense</strong> to
            support free access to the open-source directory. Third-party vendors, including Google,
            use cookies and similar technologies to serve ads based on a user&apos;s prior visits to
            GitiHub or other websites.
          </p>
          <p>
            Google&apos;s use of advertising cookies enables Google and its partners to serve
            personalized ads to you based on your visits to GitiHub and/or other sites across the
            Internet. To learn how Google collects and processes data when you visit partner sites,
            review{' '}
            <a
              href="https://policies.google.com/technologies/partner-sites"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium"
            >
              How Google uses information from sites or apps that use our services
            </a>
            .
          </p>
          <p>
            You may opt out of personalized advertising at any time by visiting{' '}
            <a
              href="https://adssettings.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium"
            >
              Google Ads Settings
            </a>
            . You can also opt out of a third-party vendor&apos;s use of cookies for personalized
            advertising by visiting{' '}
            <a
              href="https://www.aboutads.info/choices/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium"
            >
              www.aboutads.info
            </a>{' '}
            (US) or{' '}
            <a
              href="https://www.youronlinechoices.eu/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium"
            >
              Your Online Choices
            </a>{' '}
            (EU), or by clearing and blocking cookies in your browser settings.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            3. EEA, UK, Switzerland &amp; US State Privacy Rights
          </h2>
          <p>
            Where required by applicable privacy regulations—including the EU/UK GDPR, Swiss FADP,
            and US state privacy laws (such as CCPA/CPRA)—visitors are presented with a consent
            choice through Google&apos;s certified consent management platform before non-essential
            advertising cookies are stored. You may choose non-personalized ads, withdraw or update
            your consent preferences at any time, and exercise rights to access, export, or delete
            your personal account data.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            4. User-Controlled Visibility
          </h2>
          <p>
            Public profiles are disabled by default. In the{' '}
            <a
              href="/settings/privacy"
              onClick={handleLink('/settings/privacy')}
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium"
            >
              Privacy Centre
            </a>
            , you control individually whether your profile page, avatar, biography, location,
            external links, saved software, collections, reviews, achievements, or statistics appear
            publicly. Disabled fields are stripped from public documents and blocked by Firestore
            security rules.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            5. Third-Party APIs &amp; Direct Downloads
          </h2>
          <p>
            Repository metadata, READMEs, releases, and search results are retrieved from the public
            GitHub REST API. When you click a download link, your browser downloads the file directly
            from GitHub under GitHub&apos;s privacy terms.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            6. Children&apos;s Privacy
          </h2>
          <p>
            GitiHub is a general-audience developer software directory and is not directed to
            children under the age of 13. We do not knowingly collect personal information from
            children under 13.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            7. Data Portability, Deletion &amp; Privacy Contact
          </h2>
          <p>
            You can export all saved library items and account metadata as JSON at any time from{' '}
            <a
              href="/settings/security"
              onClick={handleLink('/settings/security')}
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium"
            >
              Settings &rarr; Security &amp; Data
            </a>
            , or permanently delete your cloud account records with immediate effect. For any
            privacy, cookie, or data-removal questions, please reach us via our{' '}
            <a
              href="/contact"
              onClick={handleLink('/contact')}
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium"
            >
              Contact page
            </a>
            .
          </p>
        </section>
      </article>
    </section>
  );
}

export function TermsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const handleLink = (path: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <section className="max-w-[920px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <PageHeader
        eyebrow="Legal · Terms"
        title="Terms of Service"
        description="Guidelines governing software discovery, independent attribution, advertising transparency, and community contributions on GitiHub."
        breadcrumbs={[{ label: 'Terms of Service' }]}
        onNavigate={onNavigate}
      />

      <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11151F] p-6 sm:p-8 space-y-6 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            1. Independent Directory &amp; Non-Affiliation
          </h2>
          <p>
            GitiHub is an independent open-source software discovery directory and repository
            browser. GitiHub is <strong>not</strong> affiliated with, endorsed by, sponsored by, or
            officially connected to GitHub, Inc. or Microsoft Corporation. All project names, logos,
            source code, and trademarks belong to their respective owners.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            2. Open-Source Software Attribution
          </h2>
          <p>
            Each listed project remains governed by its own open-source license on GitHub. GitiHub
            links directly to official GitHub Releases and never repackages or alters third-party
            installers. Always review a project&apos;s license and release checksums before
            installing or deploying software in production.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            3. Advertising &amp; Third-Party Links
          </h2>
          <p>
            GitiHub displays advertisements through third-party networks, including Google AdSense,
            to keep the service free. Ads are clearly separated from software download actions. You
            agree not to use automated scripts, bots, or deceptive practices to generate artificial
            ad impressions or clicks. External links and advertisements lead to third-party sites
            governed by their own terms and privacy policies. See our{' '}
            <a
              href="/privacy"
              onClick={handleLink('/privacy')}
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium"
            >
              Privacy Policy
            </a>{' '}
            for cookie and ad-personalization controls.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            4. Community Conduct
          </h2>
          <p>
            When publishing reviews, public collections, or profile information, you agree not to
            post spam, infringing material, impersonate maintainers, share malicious links, or
            manipulate reputation scores. We reserve the right to remove abusive content or suspend
            accounts that violate community safety guidelines.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            5. Maintainer Updates &amp; Removal Requests
          </h2>
          <p>
            If you are a repository maintainer or copyright holder and wish to update metadata,
            correct attribution, or request removal of a listing, please submit a request through
            our{' '}
            <a
              href="/contact"
              onClick={handleLink('/contact')}
              className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline font-medium"
            >
              Contact page
            </a>
            . Valid requests are reviewed and actioned promptly.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
            6. Service Availability
          </h2>
          <p>
            GitiHub is provided on an &ldquo;as-is&rdquo; basis. Live repository statistics and
            release data depend on upstream GitHub API availability and rate limits.
          </p>
        </section>
      </article>
    </section>
  );
}

export function NotFoundPage({
  path,
  onNavigate,
  onSearch,
}: {
  path: string;
  onNavigate: (path: string) => void;
  onSearch?: (query: string) => void;
}) {
  const [query, setQuery] = useState('');

  const handleLink = (dest: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainLeftClick(e)) return;
    e.preventDefault();
    onNavigate(dest);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (!clean) {
      onNavigate('/apps');
      return;
    }
    if (onSearch) {
      onSearch(clean);
    } else {
      onNavigate('/apps');
    }
  };

  return (
    <section className="max-w-[760px] mx-auto px-4 sm:px-6 py-16 sm:py-24 text-center">
      <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] px-3 py-1 rounded-md border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30">
        404 · Route Not Found
      </div>
      <h1 className="mt-4 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
        We couldn&apos;t find that page
      </h1>
      <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-400">
        The address <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{path}</span>{' '}
        does not match an active page, repository, or public profile on GitiHub.
      </p>

      <form onSubmit={handleSubmit} className="mt-7 max-w-md mx-auto flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search apps or owner/repo..."
            aria-label="Search GitiHub"
            className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11151F] text-sm text-[#111318] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
          />
        </div>
        <button
          type="submit"
          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] text-white text-sm font-medium transition-colors cursor-pointer shrink-0"
        >
          Search
        </button>
      </form>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
        <a
          href="/"
          onClick={handleLink('/')}
          className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11151F] text-xs sm:text-sm font-medium text-[#111318] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 inline-flex items-center gap-2"
        >
          <Compass className="w-4 h-4" />
          Home Storefront
        </a>
        <a
          href="/apps"
          onClick={handleLink('/apps')}
          className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11151F] text-xs sm:text-sm font-medium text-[#111318] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 inline-flex items-center gap-2"
        >
          Browse Apps
        </a>
        <a
          href="/categories"
          onClick={handleLink('/categories')}
          className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#11151F] text-xs sm:text-sm font-medium text-[#111318] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 inline-flex items-center gap-2"
        >
          <Layers className="w-4 h-4" />
          Categories
        </a>
      </div>
    </section>
  );
}
