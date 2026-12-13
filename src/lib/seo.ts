import { getCategoryBySlug } from './categories';
import { getRouteDocumentTitle, isNoIndexRoute, type AppRouteView } from './profileRoutes';

interface SeoDescriptor {
  title: string;
  description: string;
  ogType: 'website' | 'article' | 'profile';
  noIndex: boolean;
  jsonLd: Record<string, unknown>;
}

function upsertMeta(selector: string, attrName: 'name' | 'property', attrVal: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrVal);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertJsonLd(data: Record<string, unknown>): void {
  if (typeof document === 'undefined') return;
  const id = 'gitihub-route-jsonld';
  let script = document.getElementById(id) as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(data);
}

export function buildRouteSeo(route: AppRouteView, canonicalUrl: string): SeoDescriptor {
  const title = getRouteDocumentTitle(route);
  const noIndex = isNoIndexRoute(route);
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://gitihub.vercel.app';

  const baseOrg = {
    '@type': 'Organization',
    name: 'GitiHub',
    url: origin,
  };

  switch (route.kind) {
    case 'apps':
      return {
        title,
        description:
          'Browse and filter verified open-source desktop apps, CLI tools, developer utilities, and GitHub repositories with direct release downloads.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'GitiHub Software Directory',
          url: canonicalUrl,
          publisher: baseOrg,
        },
      };
    case 'categories':
      return {
        title,
        description:
          'Explore open-source software across 14 curated domains including Developer Tools, AI & Local ML, Self-Hosted, DevOps, and Desktop Apps.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'GitiHub Software Categories',
          url: canonicalUrl,
          publisher: baseOrg,
        },
      };
    case 'category-detail': {
      const cat = getCategoryBySlug(route.slug);
      return {
        title: cat ? `${cat.name} Open-Source Software · GitiHub` : title,
        description:
          cat?.description ??
          'Discover curated open-source repositories, installers, and developer reviews in this software category.',
        ogType: 'website',
        noIndex: !cat,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: cat ? `${cat.name} Software` : 'Software Category',
          description: cat?.description ?? '',
          url: canonicalUrl,
        },
      };
    }
    case 'collections':
      return {
        title,
        description:
          'Discover public software collections and curated open-source stacks published by GitiHub community curators.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'GitiHub Curated Collections',
          url: canonicalUrl,
        },
      };
    case 'collection-detail':
      return {
        title,
        description:
          'Inspect a curated open-source software collection with direct repository insights and save-to-library support on GitiHub.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `Software Collection: ${route.slug}`,
          url: canonicalUrl,
        },
      };
    case 'reviews':
    case 'review-detail':
      return {
        title,
        description:
          'Read hands-on technical reviews and ratings written by developers evaluating open-source software on GitiHub.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'GitiHub Community Reviews',
          url: canonicalUrl,
        },
      };
    case 'repo':
      return {
        title,
        description: `Inspect ${route.owner}/${route.repo} on GitiHub — verified release downloads, repository health, README documentation, dependencies, and community reviews.`,
        ogType: 'article',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: `${route.owner}/${route.repo}`,
          applicationCategory: 'DeveloperApplication',
          operatingSystem: 'macOS, Windows, Linux',
          url: canonicalUrl,
          codeRepository: `https://github.com/${route.owner}/${route.repo}`,
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
          },
        },
      };
    case 'members':
      return {
        title,
        description:
          'Meet open-source curators, reviewers, and software maintainers sharing public collections and technical reviews on GitiHub.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'GitiHub Members Directory',
          url: canonicalUrl,
        },
      };
    case 'public-profile':
      return {
        title,
        description: `Explore @${route.username}'s public software collections, reviews, achievements, and curated open-source repositories on GitiHub.`,
        ogType: 'profile',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'ProfilePage',
          mainEntity: {
            '@type': 'Person',
            alternateName: `@${route.username}`,
            url: canonicalUrl,
          },
        },
      };
    case 'github-user':
      return {
        title,
        description: `Inspect GitHub developer @${route.login}'s public open-source repositories and profile details on GitiHub.`,
        ogType: 'profile',
        noIndex: true,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'ProfilePage',
          mainEntity: {
            '@type': 'Person',
            alternateName: `@${route.login}`,
            url: `https://github.com/${route.login}`,
          },
        },
      };
    case 'trending':
      return {
        title,
        description:
          'Track daily, weekly, and monthly trending open-source repositories across GitHub with language filters and star growth trends.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Trending GitHub Repositories',
          url: canonicalUrl,
        },
      };
    case 'feed':
      return {
        title,
        description:
          'Subscribe to your favorite open-source software categories and read live GitHub trending repository updates in one clean feed reader with RSS export.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'GitiHub Trending Feed Reader',
          url: canonicalUrl,
        },
      };
    case 'alternatives':
      return {
        title,
        description:
          'Find open-source, self-hostable alternatives to proprietary commercial applications across design, productivity, and engineering.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Open-Source Software Alternatives',
          url: canonicalUrl,
        },
      };
    case 'rankings':
      return {
        title,
        description:
          'Browse the Top 100 most starred and forked open-source repositories on GitHub with live filtering by language.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: 'Top 100 GitHub Repositories',
          url: canonicalUrl,
        },
      };
    case 'submit':
      return {
        title,
        description:
          'Verify a public GitHub repository and publish it to the GitiHub open-source app directory with platform tags and CLI install commands.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: 'Submit an Open-Source App to GitiHub',
          url: canonicalUrl,
          publisher: baseOrg,
        },
      };
    case 'about':
      return {
        title,
        description:
          'Learn how GitiHub connects developers with verified open-source releases, repository health signals, and community curation.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'AboutPage',
          name: 'About GitiHub',
          url: canonicalUrl,
        },
      };
    case 'contact':
      return {
        title,
        description:
          'Reach the GitiHub team for platform feedback, repository submissions, security disclosures, or account assistance.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'ContactPage',
          name: 'Contact GitiHub',
          url: canonicalUrl,
        },
      };
    case 'help':
      return {
        title,
        description:
          'Find answers about direct GitHub release downloads, privacy controls, collections, reputation levels, and account security on GitiHub.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          name: 'GitiHub Help Centre',
          url: canonicalUrl,
        },
      };
    case 'privacy':
      return {
        title,
        description:
          'Read the GitiHub Privacy Policy covering Google AdSense advertising cookies, opt-out controls, EEA/US privacy rights, Firebase storage, and account deletion.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: 'GitiHub Privacy Policy',
          url: canonicalUrl,
        },
      };
    case 'terms':
      return {
        title,
        description:
          'Review the GitiHub Terms of Service covering independent non-affiliation with GitHub, Inc., open-source attribution, advertising policies, and maintainer removal requests.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: 'GitiHub Terms of Service',
          url: canonicalUrl,
        },
      };
    default:
      return {
        title,
        description:
          'Discover, inspect, and download verified open-source apps, desktop releases, CLI tools, and GitHub repositories with GitiHub.',
        ogType: 'website',
        noIndex,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: 'GitiHub',
          applicationCategory: 'DeveloperApplication',
          operatingSystem: 'All',
          url: canonicalUrl,
          description:
            'Discover, inspect, and download verified open-source apps, desktop releases, CLI tools, and GitHub repositories.',
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
          },
        },
      };
  }
}

export function applyRouteSeo(route: AppRouteView): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
  const seo = buildRouteSeo(route, canonicalUrl);

  document.title = seo.title;
  upsertCanonical(canonicalUrl);
  upsertMeta('meta[name="description"]', 'name', 'description', seo.description);
  upsertMeta(
    'meta[name="robots"]',
    'name',
    'robots',
    seo.noIndex ? 'noindex, nofollow' : 'index, follow'
  );
  upsertMeta('meta[property="og:type"]', 'property', 'og:type', seo.ogType);
  upsertMeta('meta[property="og:site_name"]', 'property', 'og:site_name', 'GitiHub');
  upsertMeta('meta[property="og:title"]', 'property', 'og:title', seo.title);
  upsertMeta('meta[property="og:description"]', 'property', 'og:description', seo.description);
  upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  upsertMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
  upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', seo.title);
  upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', seo.description);
  upsertJsonLd(seo.jsonLd);
}
