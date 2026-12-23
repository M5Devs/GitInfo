import './style.css';
import { resolveRepoInput, type ParsedRepo } from './utils/parser';
import {
  formatRepoSize,
  estimateZipSnapshot,
  formatNumber,
  formatRelativeTime,
  formatFileSize,
  formatProjectAge,
} from './utils/formatters';
import { renderCommitMetric } from './utils/commitMetric';
import { findRepositoryMirror, type MirrorInfo } from './utils/mirrors';
import {
  calculateLanguageBreakdown,
  getLanguageColor,
  getLanguageExtensions,
  totalLanguageFileBytes,
} from './utils/languages';
import { getLanguageFileTree, type LanguageTreeFile } from './api/languageTree';
import {
  fetchRateLimit,
  fetchRecentClosedIssues,
  fetchRecentMergedPullRequests,
  checkUserStarredRepo,
  checkUserSponsoringAccount,
  detectPrivateRepoScope,
  getEffectiveGitHubToken,
  type GitHubIssueActivity,
} from './api/github';
import {
  fetchPlatformRepo,
  getPlatformBaseUrl,
  getPlatformLabel,
} from './api/platform';
import { PlatformApiError, type Platform, type RepoData } from './api/types';
import { isVipSponsor } from './utils/sponsors';
import {
  getStoredPat,
  setStoredPat,
  activatePat,
  getStoredOAuthToken,
  getStoredUserProfile,
  getStoredPlan,
  setStoredPlan,
  getStoredGigachadVerified,
  setStoredGigachadVerified,
  getStoredPatronVerified,
  setStoredPatronVerified,
  getAuthType,
  getPrivateRepoAccessEnabled,
  setPrivateRepoAccessEnabled,
  getStoredGitLabToken,
  setStoredGitLabToken,
  getStoredCodebergToken,
  setStoredCodebergToken,
  getStoredGiteaToken,
  setStoredGiteaToken,
  signOut,
  initiateGitHubOAuth,
  initiatePrivateOAuth,
  initiateGitLabOAuth,
  initiateCodebergOAuth,
  handleOAuthCallback,
  getOAuthCallbackProvider,
} from './utils/auth';
import {
  oauthConnectingMessage,
  oauthFailureMessage,
  oauthSuccessMessage,
} from './utils/oauthFeedback';
import {
  CODEBERG_PAT_PREFILL_URL,
  GITLAB_PAT_PREFILL_URL,
  getGiteaPatPrefillUrl,
} from './utils/tokenLinks';
import {
  applyRepoVisibilityBadge,
  applyPlatformBadge,
  getErrorPresentation,
  GITHUB_PAT_PREFILL_URL,
  type InspectionErrorKind,
} from './utils/repoVisibility';
import { getPricingTiers } from './utils/pricing';
import { calculateFuelGauge } from './utils/rateLimit';
import { initRouter, navigateTo, RouteState, isExplorePath } from './router';
import { renderCompareHTML, executeComparison } from './compare';
import { renderExploreHTML, initExploreEvents, DEFAULT_CATEGORY } from './explore';
import { renderAppsHTML, initAppsEvents } from './apps';
import { renderCommunityHealth } from './communityHealth';

// DOM Element References
const searchForm = document.getElementById('search-form') as HTMLFormElement;
const repoInput = document.getElementById('repo-input') as HTMLInputElement;
const inputError = document.getElementById('input-error') as HTMLDivElement;
const presetBtns = document.querySelectorAll('.preset-btn');
const toastContainer = document.getElementById('toast-container') as HTMLDivElement;

// PAT Modal Elements
const togglePatBtn = document.getElementById('toggle-pat-btn') as HTMLButtonElement;
const patModal = document.getElementById('pat-modal') as HTMLElement;
const closePatModalBtn = document.getElementById('close-pat-modal') as HTMLButtonElement;
const patForm = document.getElementById('pat-form') as HTMLFormElement;
const patInput = document.getElementById('pat-input') as HTMLInputElement;
const clearPatBtn = document.getElementById('clear-pat-btn') as HTMLButtonElement;
const patIndicator = document.getElementById('pat-indicator') as HTMLSpanElement;

// Pricing Modal Elements
const openPricingBtn = document.getElementById('open-pricing-btn') as HTMLButtonElement;
const pricingModal = document.getElementById('pricing-modal') as HTMLElement;
const closePricingModalBtn = document.getElementById('close-pricing-modal') as HTMLButtonElement;
const billingToggleBtn = document.getElementById('billing-toggle-btn') as HTMLButtonElement;
const billingToggleCircle = document.getElementById('billing-toggle-circle') as HTMLElement;
const billingMonthlyLabel = document.getElementById('billing-monthly-label') as HTMLElement;
const billingAnnuallyLabel = document.getElementById('billing-annually-label') as HTMLElement;
const pricingCardsContainer = document.getElementById('pricing-cards-container') as HTMLElement;
const pricingToast = document.getElementById('pricing-toast') as HTMLElement;

// Header & Rate Limit Elements
const rateLimitTrigger = document.getElementById('rate-limit-trigger') as HTMLButtonElement;
const rateLimitDropdown = document.getElementById('rate-limit-dropdown') as HTMLElement;
const userBadgeContainer = document.getElementById('user-badge-container') as HTMLElement;
const dropdownPlanBadge = document.getElementById('dropdown-plan-badge') as HTMLElement;
const dropdownGigachadStatus = document.getElementById('dropdown-gigachad-status') as HTMLElement;
const dropdownPatronStatus = document.getElementById('dropdown-patron-status') as HTMLElement;
const rateLimitCounts = document.getElementById('rate-limit-counts') as HTMLElement;
const rateLimitBar = document.getElementById('rate-limit-bar') as HTMLElement;
const rateLimitWarning = document.getElementById('rate-limit-warning') as HTMLElement;
const rateLimitReset = document.getElementById('rate-limit-reset') as HTMLElement;
const refreshRateLimitBtn = document.getElementById('refresh-rate-limit-btn') as HTMLButtonElement;
const dropdownChangeTokenBtn = document.getElementById('dropdown-change-token-btn') as HTMLButtonElement;
const dropdownSigninGithubBtn = document.getElementById('dropdown-signin-github-btn') as HTMLButtonElement;
const dropdownLogoutBtn = document.getElementById('dropdown-logout-btn') as HTMLButtonElement;
const vaultGithubBadge = document.getElementById('vault-github-badge') as HTMLElement;
const vaultGithubMasked = document.getElementById('vault-github-masked') as HTMLElement;
const vaultGithubConnectBtn = document.getElementById('vault-github-connect-btn') as HTMLButtonElement;
const vaultGithubEditBtn = document.getElementById('vault-github-edit-btn') as HTMLButtonElement;

const vaultGitlabBadge = document.getElementById('vault-gitlab-badge') as HTMLElement;
const vaultGitlabMasked = document.getElementById('vault-gitlab-masked') as HTMLElement;
const vaultGitlabConnectBtn = document.getElementById('vault-gitlab-connect-btn') as HTMLButtonElement;
const vaultGitlabManualBtn = document.getElementById('vault-gitlab-manual-btn') as HTMLButtonElement;
const vaultGitlabDisconnectBtn = document.getElementById('vault-gitlab-disconnect-btn') as HTMLButtonElement;
const vaultGitlabForm = document.getElementById('vault-gitlab-form') as HTMLFormElement;
const vaultGitlabInput = document.getElementById('vault-gitlab-input') as HTMLInputElement;

const vaultCodebergBadge = document.getElementById('vault-codeberg-badge') as HTMLElement;
const vaultCodebergMasked = document.getElementById('vault-codeberg-masked') as HTMLElement;
const vaultCodebergConnectBtn = document.getElementById('vault-codeberg-connect-btn') as HTMLButtonElement;
const vaultCodebergManualBtn = document.getElementById('vault-codeberg-manual-btn') as HTMLButtonElement;
const vaultCodebergDisconnectBtn = document.getElementById('vault-codeberg-disconnect-btn') as HTMLButtonElement;
const vaultCodebergForm = document.getElementById('vault-codeberg-form') as HTMLFormElement;
const vaultCodebergInput = document.getElementById('vault-codeberg-input') as HTMLInputElement;

const vaultGiteaBadge = document.getElementById('vault-gitea-badge') as HTMLElement;
const vaultGiteaMasked = document.getElementById('vault-gitea-masked') as HTMLElement;
const vaultGiteaManualBtn = document.getElementById('vault-gitea-manual-btn') as HTMLButtonElement;
const vaultGiteaDisconnectBtn = document.getElementById('vault-gitea-disconnect-btn') as HTMLButtonElement;
const vaultGiteaForm = document.getElementById('vault-gitea-form') as HTMLFormElement;
const vaultGiteaInput = document.getElementById('vault-gitea-input') as HTMLInputElement;
const vaultGiteaHostInput = document.getElementById('vault-gitea-host-input') as HTMLInputElement;
const vaultGiteaPrefillBtn = document.getElementById(
  'vault-gitea-prefill-btn'
) as HTMLAnchorElement;
const vaultGithubPrefillBtn = document.getElementById(
  'vault-github-prefill-btn'
) as HTMLAnchorElement;
const vaultGitlabPrefillBtn = document.getElementById(
  'vault-gitlab-prefill-btn'
) as HTMLAnchorElement;
const vaultCodebergPrefillBtn = document.getElementById(
  'vault-codeberg-prefill-btn'
) as HTMLAnchorElement;

// View Containers
const inspectView = document.getElementById('inspect-view') as HTMLElement;
const compareView = document.getElementById('compare-view') as HTMLElement;
const exploreView = document.getElementById('explore-view') as HTMLElement;
const appsView = document.getElementById('apps-view') as HTMLElement;

// Dashboard & State Displays (Inspect View)
const loadingSkeleton = document.getElementById('loading-skeleton') as HTMLElement;
const errorCard = document.getElementById('error-card') as HTMLElement;
const errorTitle = document.getElementById('error-title') as HTMLElement;
const errorMessage = document.getElementById('error-message') as HTMLElement;
const errorActionBtn = document.getElementById('error-action-btn') as HTMLButtonElement;
const privateAccessOptions = document.getElementById('private-access-options') as HTMLElement;
const privateOAuthBtn = document.getElementById('private-oauth-btn') as HTMLButtonElement;
const prefillTokenLink = document.getElementById('prefill-token-link') as HTMLAnchorElement;
const privatePatForm = document.getElementById('private-pat-form') as HTMLFormElement;
const privatePatInput = document.getElementById('private-pat-input') as HTMLInputElement;
const privatePatError = document.getElementById('private-pat-error') as HTMLElement;
const cliFallbackCard = document.getElementById('cli-fallback-card') as HTMLElement;
const cliFallbackCommand = document.getElementById('cli-fallback-command') as HTMLElement;
const copyCliFallbackBtn = document.getElementById(
  'copy-cli-fallback-btn'
) as HTMLButtonElement;
const enablePrivateScopeBtn = document.getElementById('enable-private-scope-btn') as HTMLButtonElement;
const privateAccessStatus = document.getElementById('private-access-status') as HTMLElement;
const repoDashboard = document.getElementById('repo-dashboard') as HTMLElement;

// Repo Hero Card Elements
const ownerAvatar = document.getElementById('owner-avatar') as HTMLImageElement;
const ownerLink = document.getElementById('owner-link') as HTMLAnchorElement;
const repoLink = document.getElementById('repo-link') as HTMLAnchorElement;
const repoVisibility = document.getElementById('repo-visibility') as HTMLElement;
const repoPlatformBadge = document.getElementById('repo-platform-badge') as HTMLElement;
const githubUrlBtn = document.getElementById('github-url-btn') as HTMLAnchorElement;
const viewPlatformLabel = document.getElementById('view-platform-label') as HTMLElement;
const shareLinkBtn = document.getElementById('share-link-btn') as HTMLButtonElement;
const repoDescription = document.getElementById('repo-description') as HTMLParagraphElement;
const homepageContainer = document.getElementById('homepage-container') as HTMLElement;
const homepageLink = document.getElementById('homepage-link') as HTMLAnchorElement;
const mirrorBanner = document.getElementById('mirror-banner') as HTMLElement;
const mirrorSubtitle = document.getElementById('mirror-subtitle') as HTMLElement;
const mirrorSwitchBtn = document.getElementById('mirror-switch-btn') as HTMLButtonElement;

// Hero Metrics
const heroSizeValue = document.getElementById('hero-size-value') as HTMLElement;
const heroSizeRaw = document.getElementById('hero-size-raw') as HTMLElement;
const heroSizeNote = document.getElementById('hero-size-note') as HTMLElement;
const weightBadge = document.getElementById('weight-badge') as HTMLElement;
const gaugeBar = document.getElementById('gauge-bar') as HTMLElement;

// Shallow Clone Helper Banner
const shallowCloneBanner = document.getElementById('shallow-clone-banner') as HTMLElement;
const shallowCloneCmd = document.getElementById('shallow-clone-cmd') as HTMLElement;
const copyShallowCmdBtn = document.getElementById('copy-shallow-cmd-btn') as HTMLButtonElement;

// Snapshot Card
const zipCardTitle = document.getElementById('zip-card-title') as HTMLElement;
const zipDescriptionText = document.getElementById('zip-description-text') as HTMLElement;
const downloadZipLabel = document.getElementById('download-zip-label') as HTMLElement;

// Key Stats
const statStars = document.getElementById('stat-stars') as HTMLElement;
const statForks = document.getElementById('stat-forks') as HTMLElement;
const statWatchers = document.getElementById('stat-watchers') as HTMLElement;
const statIssues = document.getElementById('stat-issues') as HTMLElement;
const statCommits = document.getElementById('stat-commits') as HTMLElement;
const statCommitsLabel = document.getElementById('stat-commits-label') as HTMLElement;

// Community Health
const communityHealthStatus = document.getElementById('community-health-status') as HTMLElement;
const issuesDisabledBadge = document.getElementById('issues-disabled-badge') as HTMLElement;
const prsDisabledBadge = document.getElementById('prs-disabled-badge') as HTMLElement;
const issuesMetricsGrid = document.getElementById('issues-metrics-grid') as HTMLElement;
const prsMetricsGrid = document.getElementById('prs-metrics-grid') as HTMLElement;
const issuesRateBar = document.getElementById('issues-rate-bar') as HTMLElement;
const prsRateBar = document.getElementById('prs-rate-bar') as HTMLElement;
const statIssuesOpen = document.getElementById('stat-issues-open') as HTMLElement;
const statIssuesClosed = document.getElementById('stat-issues-closed') as HTMLElement;
const statPrsOpen = document.getElementById('stat-prs-open') as HTMLElement;
const statPrsMerged = document.getElementById('stat-prs-merged') as HTMLElement;
const statPrsClosed = document.getElementById('stat-prs-closed') as HTMLElement;
const issueClosureRate = document.getElementById('issue-closure-rate') as HTMLElement;
const issueClosureBar = document.getElementById('issue-closure-bar') as HTMLElement;
const prMergeRate = document.getElementById('pr-merge-rate') as HTMLElement;
const prMergeBar = document.getElementById('pr-merge-bar') as HTMLElement;
const recentClosedIssuesBtn = document.getElementById('recent-closed-issues-btn') as HTMLButtonElement;
const recentMergedPrsBtn = document.getElementById('recent-merged-prs-btn') as HTMLButtonElement;
const recentActivityPanel = document.getElementById('recent-activity-panel') as HTMLElement;
const recentActivityTitle = document.getElementById('recent-activity-title') as HTMLElement;
const recentActivityList = document.getElementById('recent-activity-list') as HTMLElement;
const closeRecentActivityBtn = document.getElementById('close-recent-activity-btn') as HTMLButtonElement;

const communityHealthElements = {
  status: communityHealthStatus,
  issuesDisabledBadge,
  prsDisabledBadge,
  issuesMetricsGrid,
  prsMetricsGrid,
  issuesRateBar,
  prsRateBar,
  statIssuesOpen,
  statIssuesClosed,
  issueClosureRate,
  issueClosureBar,
  statPrsOpen,
  statPrsMerged,
  statPrsClosed,
  prMergeRate,
  prMergeBar,
  recentClosedIssuesBtn,
  recentMergedPrsBtn,
};

// Metadata
const metaLicense = document.getElementById('meta-license') as HTMLElement;
const metaBranch = document.getElementById('meta-branch') as HTMLElement;
const metaPushedLabel = document.getElementById('meta-pushed-label') as HTMLElement;
const metaPushed = document.getElementById('meta-pushed') as HTMLElement;
const metaProjectAgeItem = document.getElementById('meta-project-age-item') as HTMLElement;
const metaProjectAge = document.getElementById('meta-project-age') as HTMLAnchorElement;

// Languages
const languagesTotalCount = document.getElementById('languages-total-count') as HTMLElement;
const languagesBar = document.getElementById('languages-bar') as HTMLElement;
const languagesLegend = document.getElementById('languages-legend') as HTMLElement;

// Language File X-Ray
const languageXrayModal = document.getElementById('language-xray-modal') as HTMLElement;
const languageXrayTitle = document.getElementById('language-xray-title') as HTMLElement;
const languageXraySubtitle = document.getElementById('language-xray-subtitle') as HTMLElement;
const languageXrayDot = document.getElementById('language-xray-dot') as HTMLElement;
const languageXraySearch = document.getElementById('language-xray-search') as HTMLInputElement;
const languageXrayTruncated = document.getElementById('language-xray-truncated') as HTMLElement;
const languageXrayBody = document.getElementById('language-xray-body') as HTMLElement;
const languageXraySummary = document.getElementById('language-xray-summary') as HTMLElement;
const languageXrayFooterLabel = document.getElementById('language-xray-footer-label') as HTMLElement;
const closeLanguageXrayBtn = document.getElementById('close-language-xray') as HTMLButtonElement;


// Announcement Banner Elements
const announcementBanner = document.getElementById("announcement-banner") as HTMLElement;
const dismissAnnouncementBtn = document.getElementById("dismiss-announcement-btn") as HTMLButtonElement;

function setupAnnouncementBanner(): void {
  if (!announcementBanner) return;
  const isDismissed = localStorage.getItem("gitinfo_announcement_dismissed");
  if (isDismissed !== "true") {
    announcementBanner.classList.remove("hidden");
    announcementBanner.classList.add("flex");
  }

  dismissAnnouncementBtn?.addEventListener("click", () => {
    localStorage.setItem("gitinfo_announcement_dismissed", "true");
    announcementBanner.classList.add("max-h-0", "opacity-0", "py-0");
    announcementBanner.classList.remove("max-h-24");
    setTimeout(() => {
      announcementBanner.classList.add("hidden");
      announcementBanner.classList.remove("flex");
    }, 300);
  });
}

let currentBillingCycle: 'monthly' | 'annually' = 'monthly';
let currentRepoIsPrivate = false;
let currentInspection: ParsedRepo | null = null;
let currentRepoData: RepoData | null = null;
let currentMirror: MirrorInfo | null = null;
let recentActivityKind: 'issues' | 'prs' | null = null;
let recentActivityRequest = 0;
let languageXrayLanguage: string | null = null;
let languageXrayFiles: LanguageTreeFile[] = [];
let languageXrayRequest = 0;
let lastErrorKind: InspectionErrorKind = 'generic';
let lastErrorPlatform: Platform = 'github';

// Helper function to show elegant toast messages
export function showToast(message: string, durationMs = 3000): void {
  if (!toastContainer) return;
  const toast = document.createElement('div');
  toast.className =
    'bg-slate-900/90 text-white border border-indigo-500/40 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-2xl backdrop-blur-md transition-all duration-300 transform translate-y-2 opacity-0 flex items-center gap-2 pointer-events-auto';
  const label = document.createElement('span');
  label.textContent = message;
  toast.appendChild(label);
  toastContainer.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  });

  setTimeout(() => {
    toast.classList.add('translate-y-2', 'opacity-0');
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, durationMs);
}

// Initial state setup
async function init(): Promise<void> {
  setupEventListeners();
  setupAnnouncementBanner();

  updatePatUI();
  updateUserHeaderUI();
  vaultGithubPrefillBtn?.setAttribute('href', GITHUB_PAT_PREFILL_URL);
  vaultGitlabPrefillBtn?.setAttribute('href', GITLAB_PAT_PREFILL_URL);
  vaultCodebergPrefillBtn?.setAttribute('href', CODEBERG_PAT_PREFILL_URL);
  updateGiteaPrefillLink();

  const oauthProvider = getOAuthCallbackProvider();
  if (oauthProvider) {
    showToast(oauthConnectingMessage(oauthProvider));
  }

  try {
    const authResult = await handleOAuthCallback();
    if (authResult) {
      updatePatUI();
      updateUserHeaderUI();
      showToast(oauthSuccessMessage(authResult.provider));

      if (authResult.provider === 'github') {
        await runVerificationChecks();
        refreshRateLimitData();
      }
    }
  } catch (err) {
    console.error('Failed to exchange OAuth code:', err);
    showToast(oauthFailureMessage(oauthProvider ?? 'github', err), 8000);
  }

  if (getEffectiveGitHubToken()) {
    await runVerificationChecks();
  }

  updatePatUI();
  updateUserHeaderUI();
  updatePrivateAccessUI();
  refreshRateLimitData();

  // Initialize Router
  initRouter(handleRouteChanged);
}

function updatePrivateAccessUI(): void {
  const enabled = getPrivateRepoAccessEnabled();

  if (privateAccessStatus) {
    privateAccessStatus.textContent = enabled ? 'Enabled' : 'Off';
    privateAccessStatus.className = enabled
      ? 'px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40 w-fit'
      : 'px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700 w-fit';
  }

  if (enablePrivateScopeBtn) {
    enablePrivateScopeBtn.setAttribute('aria-pressed', String(enabled));
  }
}

function handleRouteChanged(route: RouteState): void {
  const isExploreRoute = isExplorePath(route.path);
  if (!isExploreRoute) {
    document.title = 'GitInfo — Repository Size & Metrics Inspector';
  }

  // Hide all view containers
  inspectView.classList.add('hidden');
  inspectView.classList.remove('flex');
  compareView.classList.add('hidden');
  compareView.classList.remove('flex');
  exploreView.classList.add('hidden');
  exploreView.classList.remove('flex');

  if (route.path === '/compare') {
    compareView.classList.remove('hidden');
    compareView.classList.add('flex');

    compareView.innerHTML = renderCompareHTML();
    setupCompareEvents();

    const paramA = route.queryParams.get('a');
    const paramB = route.queryParams.get('b');
    const inputA = document.getElementById('repo-a-input') as HTMLInputElement;
    const inputB = document.getElementById('repo-b-input') as HTMLInputElement;

    if (paramA && inputA) inputA.value = paramA;
    if (paramB && inputB) inputB.value = paramB;

    const valA = inputA ? inputA.value.trim() : 'facebook/react';
    const valB = inputB ? inputB.value.trim() : 'vuejs/core';

    if (valA && valB) {
      executeComparison(valA, valB);
    }
  } else if (isExploreRoute) {
    exploreView.classList.remove('hidden');
    exploreView.classList.add('flex');

    const category = route.category || DEFAULT_CATEGORY;
    exploreView.innerHTML = renderExploreHTML(category);
    void initExploreEvents(exploreView, category);
  } else if (route.path === '/apps') {
    if (appsView) {
      appsView.classList.remove('hidden');
      appsView.classList.add('flex');
      appsView.innerHTML = renderAppsHTML();
      initAppsEvents(appsView, showToast);
    }
  } else {
    // Default Route: / (Inspect View)
    inspectView.classList.remove('hidden');
    inspectView.classList.add('flex');

    const repoParam = route.queryParams.get('repo');
    if (repoParam) {
      repoInput.value = repoParam;
      void resolveRepoInput(repoParam).then((parsed) => {
        if (parsed) {
          inspectRepo(parsed);
        }
      });
    }
  }
}

function setupCompareEvents(): void {
  const compareForm = document.getElementById('compare-form') as HTMLFormElement;
  if (compareForm && !compareForm.hasAttribute('data-bound')) {
    compareForm.setAttribute('data-bound', 'true');
    compareForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const inputA = (document.getElementById('repo-a-input') as HTMLInputElement).value.trim();
      const inputB = (document.getElementById('repo-b-input') as HTMLInputElement).value.trim();

      if (inputA && inputB) {
        navigateTo(`/compare?a=${encodeURIComponent(inputA)}&b=${encodeURIComponent(inputB)}`);
      }
    });
  }
}

async function runVerificationChecks(): Promise<{ isGigachad: boolean; isPatron: boolean }> {
  const token = getEffectiveGitHubToken();
  const profile = getStoredUserProfile();
  const username = profile?.login;

  if (!token) {
    setStoredGigachadVerified(false);
    setStoredPatronVerified(false);
    if (getStoredPlan() === 'gigachad' || getStoredPlan() === 'patron') {
      setStoredPlan('guest');
    }
    return { isGigachad: false, isPatron: false };
  }

  let isGigachad = getStoredGigachadVerified();
  const starResult = await checkUserStarredRepo('M5Devs', 'GitInfo', token);
  if (starResult !== null) {
    isGigachad = starResult;
    setStoredGigachadVerified(isGigachad);
  }

  let isPatron = isVipSponsor(username);
  if (!isPatron) {
    const sponsorResult = await checkUserSponsoringAccount('M5Devs', token);
    if (sponsorResult !== null) {
      isPatron = sponsorResult;
      setStoredPatronVerified(isPatron);
    } else {
      isPatron = getStoredPatronVerified();
    }
  } else {
    setStoredPatronVerified(true);
  }

  const currentPlan = getStoredPlan();
  if (currentPlan === 'gigachad' && !isGigachad) {
    setStoredPlan('pro');
  } else if (currentPlan === 'patron' && !isPatron) {
    setStoredPlan('pro');
  }

  return { isGigachad, isPatron };
}

function maskVaultToken(token: string): string {
  if (token.startsWith('github_pat_')) return 'github_pat_••••••••';
  if (token.startsWith('ghp_')) return 'ghp_••••••••';
  if (token.startsWith('gho_')) return 'gho_••••••••';
  if (token.startsWith('glpat-')) return 'glpat-••••••••';
  if (token.startsWith('gldt-')) return 'gldt-••••••••';
  if (token.startsWith('codeberg_')) return 'codeberg_••••••••';
  return '••••••••';
}

function applyVaultProviderStatus(
  badge: HTMLElement,
  masked: HTMLElement,
  disconnectBtn: HTMLButtonElement,
  token: string | null
): void {
  const connected = Boolean(token);

  if (badge) {
    badge.textContent = connected ? 'Connected ✅' : 'Not connected';
    badge.className = connected
      ? 'px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
      : 'px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700';
  }

  if (masked) {
    masked.textContent = token ? maskVaultToken(token) : '—';
  }

  if (disconnectBtn) {
    disconnectBtn.classList.toggle('hidden', !connected);
  }
}

function showVaultTokenForm(form: HTMLFormElement, input: HTMLInputElement): void {
  if (!form || !input) return;
  form.classList.remove('hidden');
  form.classList.add('flex');
  input.focus();
}

function hideVaultTokenForm(form: HTMLFormElement): void {
  if (!form) return;
  form.classList.add('hidden');
  form.classList.remove('flex');
}

function toggleVaultTokenForm(form: HTMLFormElement, input: HTMLInputElement): void {
  if (!form || !input) return;
  if (form.classList.contains('hidden')) {
    showVaultTokenForm(form, input);
  } else {
    hideVaultTokenForm(form);
  }
}

function updateGiteaPrefillLink(): void {
  if (!vaultGiteaPrefillBtn) return;

  const inspectedHost =
    currentInspection?.platform === 'gitea' ? currentInspection.customHost : undefined;
  const host = vaultGiteaHostInput?.value.trim() || inspectedHost || 'gitea.com';

  vaultGiteaPrefillBtn.href = getGiteaPatPrefillUrl(host);
}

function openVaultForPlatform(platform: Platform): void {
  rateLimitDropdown.classList.remove('hidden');
  rateLimitDropdown.classList.add('flex');

  if (platform === 'gitlab') {
    showVaultTokenForm(vaultGitlabForm, vaultGitlabInput);
  } else if (platform === 'codeberg') {
    showVaultTokenForm(vaultCodebergForm, vaultCodebergInput);
  } else if (platform === 'gitea') {
    if (currentInspection?.platform === 'gitea' && currentInspection.customHost) {
      vaultGiteaHostInput.value = currentInspection.customHost;
    }
    updateGiteaPrefillLink();
    showVaultTokenForm(vaultGiteaForm, vaultGiteaInput);
  } else {
    patModal.classList.remove('hidden');
    patInput.focus();
  }
}

function updatePatUI(): void {
  const currentPat = getStoredPat();
  if (currentPat) {
    patInput.value = currentPat;
    if (patIndicator) {
      patIndicator.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400';
    }
  } else {
    patInput.value = '';
    if (patIndicator) {
      patIndicator.className = 'w-1.5 h-1.5 rounded-full bg-slate-500';
    }
  }

  if (vaultGithubBadge) {
    if (currentPat) {
      vaultGithubBadge.textContent = 'Active (Private Org Access Enabled)';
      vaultGithubBadge.className =
        'px-2 py-0.5 rounded-md text-[9px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 text-right leading-tight whitespace-nowrap';
    } else {
      vaultGithubBadge.textContent = 'Not connected';
      vaultGithubBadge.className =
        'px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700';
    }
  }

  if (vaultGithubMasked) {
    vaultGithubMasked.textContent = currentPat ? maskVaultToken(currentPat) : '—';
  }

  if (vaultGithubEditBtn) {
    vaultGithubEditBtn.textContent = currentPat ? 'Remove / Edit' : 'Add Token';
  }

  applyVaultProviderStatus(
    vaultGitlabBadge,
    vaultGitlabMasked,
    vaultGitlabDisconnectBtn,
    getStoredGitLabToken()
  );
  applyVaultProviderStatus(
    vaultCodebergBadge,
    vaultCodebergMasked,
    vaultCodebergDisconnectBtn,
    getStoredCodebergToken()
  );
  applyVaultProviderStatus(
    vaultGiteaBadge,
    vaultGiteaMasked,
    vaultGiteaDisconnectBtn,
    getStoredGiteaToken()
  );
}

function updateUserHeaderUI(): void {
  const profile = getStoredUserProfile();
  const oauthToken = getStoredOAuthToken();
  const patToken = getStoredPat();
  const plan = getStoredPlan();

  const isGigachadVerified = getStoredGigachadVerified();
  const isPatronVerified = getStoredPatronVerified();

  userBadgeContainer.innerHTML = '';

  if (profile && oauthToken) {
    const avatar = document.createElement('img');
    avatar.src = profile.avatar_url;
    avatar.alt = profile.login;
    avatar.className = 'w-5 h-5 rounded-full border border-indigo-500/50';

    const username = document.createElement('span');
    username.className = 'font-semibold text-xs text-white max-w-[100px] truncate';
    username.textContent = profile.login;

    const badge = document.createElement('span');
    if (plan === 'patron') {
      badge.className =
        'px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-pink-500/20 text-pink-300 border border-pink-500/30 shadow-sm shadow-pink-500/30 animate-pulse';
      badge.textContent = 'Patron 💖';
    } else if (plan === 'gigachad') {
      badge.className =
        'px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30 shadow-sm shadow-amber-500/30 animate-pulse';
      badge.textContent = 'Gigachad 🗿';
    } else {
      badge.className =
        'px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-500/30';
      badge.textContent = 'Pro';
    }

    userBadgeContainer.appendChild(avatar);
    userBadgeContainer.appendChild(username);
    userBadgeContainer.appendChild(badge);

    dropdownLogoutBtn.classList.remove('hidden');
    dropdownLogoutBtn.classList.add('flex');
    dropdownSigninGithubBtn.parentElement?.classList.add('hidden');
  } else if (patToken) {
    const icon = document.createElement('span');
    icon.textContent = '🔑';

    const text = document.createElement('span');
    text.className = 'font-medium text-xs text-indigo-300';
    text.textContent = '5k req/hr (PAT)';

    const badge = document.createElement('span');
    if (plan === 'patron') {
      badge.className = 'px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-pink-500/20 text-pink-300 border border-pink-500/30';
      badge.textContent = 'Patron 💖';
    } else if (plan === 'gigachad') {
      badge.className = 'px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30';
      badge.textContent = 'Gigachad 🗿';
    }

    userBadgeContainer.appendChild(icon);
    userBadgeContainer.appendChild(text);
    if (plan === 'patron' || plan === 'gigachad') {
      userBadgeContainer.appendChild(badge);
    }

    dropdownLogoutBtn.classList.remove('hidden');
    dropdownLogoutBtn.classList.add('flex');
    dropdownSigninGithubBtn.parentElement?.classList.remove('hidden');
  } else {
    const icon = document.createElement('span');
    icon.textContent = '⚡';

    const text = document.createElement('span');
    text.className = 'font-medium text-xs text-slate-300';
    text.textContent = '60 req/hr (Guest)';

    const upgradeLink = document.createElement('span');
    upgradeLink.className = 'text-[10px] font-bold text-indigo-400 hover:underline ml-1';
    upgradeLink.textContent = 'Upgrade';

    userBadgeContainer.appendChild(icon);
    userBadgeContainer.appendChild(text);
    userBadgeContainer.appendChild(upgradeLink);

    dropdownLogoutBtn.classList.add('hidden');
    dropdownLogoutBtn.classList.remove('flex');
    dropdownSigninGithubBtn.parentElement?.classList.remove('hidden');
  }

  if (plan === 'patron') {
    dropdownPlanBadge.textContent = 'Patron 💖';
    dropdownPlanBadge.className = 'px-2 py-0.5 text-[10px] font-bold rounded-full bg-pink-500/20 text-pink-300 border border-pink-500/30';
  } else if (plan === 'gigachad') {
    dropdownPlanBadge.textContent = 'Gigachad 🗿';
    dropdownPlanBadge.className = 'px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30';
  } else if (oauthToken || patToken) {
    dropdownPlanBadge.textContent = 'Pro Plan (5,000/hr)';
    dropdownPlanBadge.className = 'px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30';
  } else {
    dropdownPlanBadge.textContent = 'Guest Tier (60/hr)';
    dropdownPlanBadge.className = 'px-2 py-0.5 text-[10px] font-bold rounded-full bg-slate-800 text-slate-400 border border-slate-700';
  }

  if (dropdownGigachadStatus) {
    if (isGigachadVerified) {
      dropdownGigachadStatus.textContent = '✅ Verified';
      dropdownGigachadStatus.className =
        'text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm shadow-emerald-500/20';
    } else {
      dropdownGigachadStatus.textContent = '🔒 Locked';
      dropdownGigachadStatus.className =
        'text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700';
    }
  }

  if (dropdownPatronStatus) {
    if (isPatronVerified) {
      dropdownPatronStatus.textContent = '✅ Verified';
      dropdownPatronStatus.className =
        'text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-pink-500/20 text-pink-300 border border-pink-500/30 shadow-sm shadow-pink-500/20';
    } else {
      dropdownPatronStatus.textContent = '🔒 Locked';
      dropdownPatronStatus.className =
        'text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700';
    }
  }
}

async function refreshRateLimitData(): Promise<void> {
  try {
    const status = await fetchRateLimit();
    const gauge = calculateFuelGauge(status);

    rateLimitCounts.textContent = `${formatNumber(gauge.remaining)} / ${formatNumber(gauge.limit)}`;
    rateLimitBar.className = `h-full rounded-full transition-all duration-500 ${gauge.barColorClass}`;
    rateLimitBar.style.width = `${gauge.percentageRemaining}%`;

    if (gauge.warningMsg) {
      rateLimitWarning.textContent = gauge.warningMsg;
      rateLimitWarning.classList.remove('hidden');
    } else {
      rateLimitWarning.classList.add('hidden');
    }

    rateLimitReset.textContent = gauge.resetFormatted;
  } catch (err) {
    console.error('Failed to fetch rate limit:', err);
    rateLimitCounts.textContent = 'Error loading limit';
  }
}

function renderPricingModal(): void {
  const plan = getStoredPlan();
  const isAuthenticated = getAuthType() !== 'guest';
  const verification = {
    isGigachad: getStoredGigachadVerified(),
    isPatron: getStoredPatronVerified(),
  };

  const tiers = getPricingTiers(plan, isAuthenticated, currentBillingCycle, verification);

  pricingCardsContainer.innerHTML = '';

  tiers.forEach((tier) => {
    const card = document.createElement('div');
    const isPopular = tier.popular;

    card.className = `flex flex-col justify-between p-5 rounded-2xl border transition-all duration-200 ${
      isPopular
        ? 'bg-gradient-to-b from-indigo-950/80 to-slate-900 border-indigo-500/60 shadow-xl shadow-indigo-500/10 ring-1 ring-indigo-500/40 relative'
        : 'bg-slate-900/80 border-slate-800 hover:border-slate-700 relative'
    }`;

    let statusBadgeHtml = '';
    if (tier.isVerified) {
      statusBadgeHtml = `<span class="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm shadow-emerald-500/30 flex items-center gap-1">✅ Verified</span>`;
    } else if (tier.isLocked && tier.id !== 'guest' && tier.id !== 'pro') {
      statusBadgeHtml = `<span class="px-2 py-0.5 text-[10px] font-extrabold rounded-full bg-slate-800/80 text-slate-400 border border-slate-700/60 flex items-center gap-1">🔒 Locked</span>`;
    }

    let topBadgeHtml = '';
    if (tier.badge) {
      topBadgeHtml = `<span class="px-2.5 py-0.5 text-[10px] font-extrabold rounded-full bg-gradient-to-r from-indigo-500 to-pink-500 text-white shadow-md">${tier.badge}</span>`;
    }

    const headerBadgesHtml = `<div class="absolute -top-3 right-4 flex items-center gap-1.5">${topBadgeHtml}${statusBadgeHtml}</div>`;

    const perksList = tier.perks
      .map(
        (perk) => `
      <li class="flex items-start gap-2 text-xs text-slate-300">
        <svg class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
        <span>${perk}</span>
      </li>
    `
      )
      .join('');

    let buttonClass =
      'w-full py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center text-center ';
    if (tier.ctaAction === 'current' || tier.ctaAction === 'active') {
      buttonClass += 'bg-slate-800 text-slate-400 cursor-default border border-slate-700/60';
    } else if (tier.ctaAction === 'github_login') {
      buttonClass += 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/25';
    } else if (tier.ctaAction === 'select_pro' || tier.ctaAction === 'select_gigachad' || tier.ctaAction === 'select_patron') {
      buttonClass += 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/25';
    } else if (tier.ctaAction === 'star') {
      buttonClass += 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30';
    } else if (tier.ctaAction === 'sponsor') {
      buttonClass += 'bg-gradient-to-r from-pink-600 to-rose-500 hover:from-pink-500 hover:to-rose-400 text-white shadow-lg shadow-pink-600/20';
    }

    let recheckBtnHtml = '';
    if (isAuthenticated && tier.isLocked) {
      if (tier.id === 'gigachad') {
        recheckBtnHtml = `<button type="button" class="w-full mt-2 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/20 transition-all flex items-center justify-center gap-1" data-action="recheck_star"><span>⭐ Re-check Star Status</span></button>`;
      } else if (tier.id === 'patron') {
        recheckBtnHtml = `<button type="button" class="w-full mt-2 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-pink-300 border border-pink-500/20 transition-all flex items-center justify-center gap-1" data-action="recheck_sponsor"><span>💖 Re-check Sponsor Status</span></button>`;
      }
    }

    card.innerHTML = `
      ${headerBadgesHtml}
      <div class="space-y-3">
        <div>
          <h3 class="text-base font-bold text-white">${tier.name}</h3>
          <div class="flex items-baseline gap-1 mt-1">
            <span class="text-2xl font-extrabold text-white">${tier.price}</span>
            <span class="text-xs text-slate-400">${tier.period}</span>
          </div>
          <p class="text-[11px] font-mono text-indigo-400 font-semibold mt-1">${tier.limitText}</p>
        </div>
        <ul class="space-y-2 pt-2 border-t border-slate-800">
          ${perksList}
        </ul>
      </div>
      <div class="pt-5 flex flex-col">
        <button type="button" class="${buttonClass}" data-action="${tier.ctaAction}">
          ${tier.ctaText}
        </button>
        ${recheckBtnHtml}
      </div>
    `;

    pricingCardsContainer.appendChild(card);
  });

  pricingCardsContainer.querySelectorAll('button[data-action]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const action = (e.currentTarget as HTMLElement).getAttribute('data-action');
      if (action === 'github_login') {
        pricingModal.classList.add('hidden');
        initiateGitHubOAuth();
      } else if (action === 'star') {
        window.open('https://github.com/M5Devs/GitInfo', '_blank', 'noopener,noreferrer');
        if (isAuthenticated) {
          await runVerificationChecks();
          updateUserHeaderUI();
          renderPricingModal();
        }
      } else if (action === 'sponsor') {
        window.open('https://github.com/sponsors/M5Devs', '_blank', 'noopener,noreferrer');
        if (isAuthenticated) {
          await runVerificationChecks();
          updateUserHeaderUI();
          renderPricingModal();
        }
      } else if (action === 'select_gigachad') {
        setStoredPlan('gigachad');
        updateUserHeaderUI();
        renderPricingModal();
      } else if (action === 'select_patron') {
        setStoredPlan('patron');
        updateUserHeaderUI();
        renderPricingModal();
      } else if (action === 'select_pro') {
        setStoredPlan('pro');
        updateUserHeaderUI();
        renderPricingModal();
      } else if (action === 'recheck_star' || action === 'recheck_sponsor') {
        const currentBtn = e.currentTarget as HTMLButtonElement;
        currentBtn.innerText = 'Checking...';
        currentBtn.disabled = true;
        await runVerificationChecks();
        updateUserHeaderUI();
        renderPricingModal();
      }
    });
  });
}

function setupEventListeners(): void {
  repoInput.addEventListener('input', () => {
    hideInputError();
  });

  searchForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = repoInput.value.trim();
    if (!query) {
      showInputError('Please enter a GitHub, GitLab, Codeberg, Gitea, Gerrit, or GoogleSource repository URL or owner/repo string.');
      return;
    }

    const parsed = await resolveRepoInput(query);
    if (!parsed) {
      showInputError(
        'Invalid repository format. Use "owner/repo" or a GitHub, GitLab, Codeberg, Gitea, Gerrit, or self-hosted Git URL.'
      );
      return;
    }

    hideInputError();
    navigateTo(`/?repo=${encodeURIComponent(parsed.canonicalUrl)}`);
    inspectRepo(parsed);
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const repoAttr = btn.getAttribute('data-repo');
      if (repoAttr) {
        repoInput.value = repoAttr;
        hideInputError();
        const parsed = await resolveRepoInput(repoAttr);
        if (parsed) {
          navigateTo(`/?repo=${encodeURIComponent(parsed.canonicalUrl)}`);
          inspectRepo(parsed);
        }
      }
    });
  });

  shareLinkBtn?.addEventListener('click', () => {
    const url = window.location.href;
    const message = currentRepoIsPrivate
      ? 'Private repo link copied. Viewers need repository access to open it. 🔒'
      : 'Link copied to clipboard! 📋';

    const notify = () => showToast(message);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(notify).catch(notify);
    } else {
      notify();
    }
  });

  mirrorSwitchBtn?.addEventListener('click', () => {
    if (!currentMirror) return;
    repoInput.value = currentMirror.canonicalUrl;
    hideInputError();
    navigateTo(`/?repo=${encodeURIComponent(currentMirror.canonicalUrl)}`);
  });

  copyShallowCmdBtn?.addEventListener('click', () => {
    const cmdText = shallowCloneCmd.textContent || '';
    if (navigator.clipboard && cmdText) {
      navigator.clipboard.writeText(cmdText).then(() => {
        showToast('Shallow clone command copied! 📋');
      }).catch(() => {
        showToast('Shallow clone command copied! 📋');
      });
    }
  });

  togglePatBtn?.addEventListener('click', () => {
    patModal.classList.toggle('hidden');
  });

  closePatModalBtn?.addEventListener('click', () => {
    patModal.classList.add('hidden');
  });

  enablePrivateScopeBtn?.addEventListener('click', () => {
    initiatePrivateOAuth();
  });

  patForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const newToken = patInput.value.trim();
    if (newToken) {
      activatePat(newToken);
      const hasPrivateScope = await detectPrivateRepoScope(newToken);
      if (hasPrivateScope) {
        setPrivateRepoAccessEnabled(true);
      }
      await runVerificationChecks();
    } else {
      setStoredPat('');
    }
    updatePatUI();
    updateUserHeaderUI();
    updatePrivateAccessUI();
    refreshRateLimitData();
    patModal.classList.add('hidden');

    const query = repoInput.value.trim();
    if (currentInspection) {
      inspectRepo(
        currentInspection,
        currentInspection.platform === 'github' ? newToken || undefined : undefined
      );
    } else if (query) {
      const parsed = await resolveRepoInput(query);
      if (parsed) {
        inspectRepo(parsed, parsed.platform === 'github' ? newToken || undefined : undefined);
      }
    }
  });

  clearPatBtn?.addEventListener('click', () => {
    setStoredPat('');
    runVerificationChecks();
    updatePatUI();
    updateUserHeaderUI();
    refreshRateLimitData();
  });

  openPricingBtn.addEventListener('click', async () => {
    if (getEffectiveGitHubToken()) {
      await runVerificationChecks();
      updateUserHeaderUI();
    }
    renderPricingModal();
    pricingModal.classList.remove('hidden');
  });

  closePricingModalBtn.addEventListener('click', () => {
    pricingModal.classList.add('hidden');
  });

  billingToggleBtn.addEventListener('click', () => {
    if (currentBillingCycle === 'monthly') {
      currentBillingCycle = 'annually';
      billingToggleBtn.classList.replace('bg-indigo-600', 'bg-emerald-600');
      billingToggleCircle.style.transform = 'translateX(24px)';
      billingMonthlyLabel.className = 'text-xs font-medium text-slate-400';
      billingAnnuallyLabel.className = 'text-xs font-bold text-white';
      pricingToast.classList.remove('hidden');
    } else {
      currentBillingCycle = 'monthly';
      billingToggleBtn.classList.replace('bg-emerald-600', 'bg-indigo-600');
      billingToggleCircle.style.transform = 'translateX(0px)';
      billingMonthlyLabel.className = 'text-xs font-bold text-white';
      billingAnnuallyLabel.className = 'text-xs font-medium text-slate-400';
      pricingToast.classList.add('hidden');
    }
    renderPricingModal();
  });

  rateLimitTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    rateLimitDropdown.classList.toggle('hidden');
    rateLimitDropdown.classList.toggle('flex');
  });

  document.addEventListener('click', (e) => {
    if (!rateLimitDropdown.contains(e.target as Node) && !rateLimitTrigger.contains(e.target as Node)) {
      rateLimitDropdown.classList.add('hidden');
      rateLimitDropdown.classList.remove('flex');
    }
  });

  refreshRateLimitBtn.addEventListener('click', async () => {
    if (getEffectiveGitHubToken()) {
      await runVerificationChecks();
      updateUserHeaderUI();
    }
    refreshRateLimitData();
  });

  dropdownChangeTokenBtn.addEventListener('click', () => {
    rateLimitDropdown.classList.add('hidden');
    rateLimitDropdown.classList.remove('flex');
    patModal.classList.remove('hidden');
    patInput.focus();
  });

  vaultGithubEditBtn?.addEventListener('click', () => {
    rateLimitDropdown.classList.add('hidden');
    rateLimitDropdown.classList.remove('flex');
    patModal.classList.remove('hidden');
    patInput.focus();
  });

  vaultGithubConnectBtn?.addEventListener('click', () => {
    rateLimitDropdown.classList.add('hidden');
    rateLimitDropdown.classList.remove('flex');
    initiateGitHubOAuth();
  });

  vaultGitlabConnectBtn?.addEventListener('click', () => {
    if (!initiateGitLabOAuth()) {
      showToast('GitLab OAuth is not configured. Add a personal access token instead. 🦊');
      showVaultTokenForm(vaultGitlabForm, vaultGitlabInput);
    }
  });

  vaultGitlabManualBtn?.addEventListener('click', () => {
    toggleVaultTokenForm(vaultGitlabForm, vaultGitlabInput);
  });

  vaultGitlabDisconnectBtn?.addEventListener('click', () => {
    setStoredGitLabToken(null);
    updatePatUI();
    updateUserHeaderUI();
    showToast('GitLab token removed from the Vault.');
    if (currentInspection?.platform === 'gitlab') {
      inspectRepo(currentInspection);
    }
  });

  vaultGitlabForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const token = vaultGitlabInput.value.trim();
    if (!token) {
      vaultGitlabInput.focus();
      return;
    }

    setStoredGitLabToken(token);
    vaultGitlabInput.value = '';
    hideVaultTokenForm(vaultGitlabForm);
    updatePatUI();
    updateUserHeaderUI();
    showToast('GitLab token saved in the Vault. 🦊');
    if (currentInspection?.platform === 'gitlab') {
      inspectRepo(currentInspection, token);
    }
  });

  vaultCodebergConnectBtn?.addEventListener('click', () => {
    if (!initiateCodebergOAuth()) {
      showToast('Codeberg OAuth is not configured. Add a personal access token instead. 🏔️');
      showVaultTokenForm(vaultCodebergForm, vaultCodebergInput);
    }
  });

  vaultCodebergManualBtn?.addEventListener('click', () => {
    toggleVaultTokenForm(vaultCodebergForm, vaultCodebergInput);
  });

  vaultCodebergDisconnectBtn?.addEventListener('click', () => {
    setStoredCodebergToken(null);
    updatePatUI();
    updateUserHeaderUI();
    showToast('Codeberg token removed from the Vault.');
    if (currentInspection?.platform === 'codeberg') {
      inspectRepo(currentInspection);
    }
  });

  vaultCodebergForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const token = vaultCodebergInput.value.trim();
    if (!token) {
      vaultCodebergInput.focus();
      return;
    }

    setStoredCodebergToken(token);
    vaultCodebergInput.value = '';
    hideVaultTokenForm(vaultCodebergForm);
    updatePatUI();
    updateUserHeaderUI();
    showToast('Codeberg token saved in the Vault. 🏔️');
    if (currentInspection?.platform === 'codeberg') {
      inspectRepo(currentInspection, token);
    }
  });

  vaultGiteaManualBtn?.addEventListener('click', () => {
    updateGiteaPrefillLink();
    toggleVaultTokenForm(vaultGiteaForm, vaultGiteaInput);
  });

  vaultGiteaHostInput?.addEventListener('input', updateGiteaPrefillLink);

  vaultGiteaDisconnectBtn?.addEventListener('click', () => {
    setStoredGiteaToken(null);
    updatePatUI();
    updateUserHeaderUI();
    showToast('Gitea token removed from the Vault.');
    if (currentInspection?.platform === 'gitea') {
      inspectRepo(currentInspection);
    }
  });

  vaultGiteaForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const token = vaultGiteaInput.value.trim();
    if (!token) {
      vaultGiteaInput.focus();
      return;
    }

    setStoredGiteaToken(token);
    vaultGiteaInput.value = '';
    hideVaultTokenForm(vaultGiteaForm);
    updatePatUI();
    updateUserHeaderUI();
    showToast('Gitea token saved in the Vault. 🍵');
    if (currentInspection?.platform === 'gitea') {
      inspectRepo(currentInspection, token);
    }
  });

  dropdownSigninGithubBtn.addEventListener('click', () => {
    rateLimitDropdown.classList.add('hidden');
    rateLimitDropdown.classList.remove('flex');
    initiateGitHubOAuth();
  });

  dropdownLogoutBtn.addEventListener('click', () => {
    signOut();
    updatePatUI();
    updateUserHeaderUI();
    updatePrivateAccessUI();
    refreshRateLimitData();
    rateLimitDropdown.classList.add('hidden');
    rateLimitDropdown.classList.remove('flex');
  });

  copyCliFallbackBtn?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(cliFallbackCommand.textContent || '');
      showToast('CLI command copied! 📋');
    } catch {
      showToast('Could not copy the CLI command. Please copy it manually.');
    }
  });

  errorActionBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (lastErrorPlatform !== 'github') {
      openVaultForPlatform(lastErrorPlatform);
      return;
    }

    if (lastErrorKind === 'rateLimit') {
      initiateGitHubOAuth();
    }
  });

  prefillTokenLink?.setAttribute('href', GITHUB_PAT_PREFILL_URL);

  privateOAuthBtn?.addEventListener('click', () => {
    initiatePrivateOAuth();
  });

  privatePatForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = privatePatInput.value.trim();
    if (!token) {
      privatePatError.textContent = 'Enter a GitHub token to continue.';
      privatePatError.classList.remove('hidden');
      privatePatInput.focus();
      return;
    }

    privatePatError.classList.add('hidden');
    activatePat(token, true);

    const query = repoInput.value.trim();
    if (currentInspection) {
      inspectRepo(currentInspection, token);
    } else if (query) {
      const parsed = await resolveRepoInput(query);
      if (parsed) {
        inspectRepo(parsed, token);
      }
    }
    privatePatInput.value = '';

    const hasPrivateScope = await detectPrivateRepoScope(token);
    if (hasPrivateScope) {
      setPrivateRepoAccessEnabled(true);
    }

    updatePatUI();
    updateUserHeaderUI();
    updatePrivateAccessUI();
    refreshRateLimitData();
  });

  recentClosedIssuesBtn?.addEventListener('click', () => {
    void toggleRecentActivity('issues');
  });

  recentMergedPrsBtn?.addEventListener('click', () => {
    void toggleRecentActivity('prs');
  });

  closeRecentActivityBtn?.addEventListener('click', closeRecentActivity);

  closeLanguageXrayBtn?.addEventListener('click', closeLanguageXray);

  languageXrayModal?.addEventListener('click', (event) => {
    if (event.target === languageXrayModal) closeLanguageXray();
  });

  languageXraySearch?.addEventListener('input', () => {
    if (currentRepoData && languageXrayLanguage) {
      renderLanguageXrayFiles(languageXrayLanguage);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeLanguageXray();
      closeRecentActivity();
    }
  });
}

function showInputError(msg: string): void {
  inputError.textContent = msg;
  inputError.classList.remove('hidden');
}

function hideInputError(): void {
  inputError.classList.add('hidden');
  inputError.textContent = '';
}

async function inspectRepo(parsed: ParsedRepo, tokenOverride?: string): Promise<void> {
  currentInspection = parsed;
  showLoading();

  try {
    const repoData = await fetchPlatformRepo(
      parsed.platform,
      parsed.owner,
      parsed.repo,
      tokenOverride,
      parsed.customHost,
      parsed.basePath,
      parsed.project
    );
    renderDashboard(repoData);

    if (parsed.platform === 'github') {
      refreshRateLimitData();
    }
  } catch (err: any) {
    if (err instanceof PlatformApiError) {
      const kind: InspectionErrorKind = err.isRateLimit
        ? 'rateLimit'
        : err.isNotFound
          ? 'notFound'
          : err.isForbidden
            ? 'forbidden'
            : 'generic';
      if (err.platform !== 'github') {
        updatePatUI();
        updateUserHeaderUI();
      }
      showError(err.message, kind, err.platform, err.isCorsBlocked);
    } else {
      showError('An unexpected error occurred. Please try again.', 'generic', parsed.platform);
    }
  }
}

function showLoading(): void {
  currentRepoIsPrivate = false;
  closeLanguageXray();
  closeRecentActivity();
  repoDashboard.classList.add('hidden');
  errorCard.classList.add('hidden');
  loadingSkeleton.classList.remove('hidden');
  loadingSkeleton.classList.add('flex');
}

function showError(
  msg: string,
  kind: InspectionErrorKind = 'generic',
  platform: Platform = currentInspection?.platform ?? 'github',
  showCliFallback = false
): void {
  loadingSkeleton.classList.add('hidden');
  loadingSkeleton.classList.remove('flex');
  repoDashboard.classList.add('hidden');
  currentRepoIsPrivate = false;
  lastErrorKind = kind;
  lastErrorPlatform = platform;

  const presentation = getErrorPresentation(kind, getAuthType(), msg, platform);
  errorTitle.textContent = presentation.title;
  errorMessage.textContent = presentation.message;

  cliFallbackCard.classList.add('hidden');
  cliFallbackCard.classList.remove('flex');
  if (showCliFallback) {
    const repoUrl = currentInspection
      ? `${getPlatformBaseUrl(platform, currentInspection.customHost)}${
          currentInspection.basePath ? `/${currentInspection.basePath}` : ''
        }/${currentInspection.project}`
      : '<repo-url>';
    cliFallbackCommand.textContent = `npx @m5dev/gitinfo ${repoUrl}`;
    cliFallbackCard.classList.remove('hidden');
    cliFallbackCard.classList.add('flex');
  }

  const isPrivate = kind === 'notFound' || kind === 'forbidden';
  const showPrivateOptions = isPrivate && platform === 'github';

  if (showPrivateOptions) {
    privateAccessOptions.classList.remove('hidden');
    privateAccessOptions.classList.add('flex');
    privatePatError.classList.add('hidden');
  } else {
    privateAccessOptions.classList.add('hidden');
    privateAccessOptions.classList.remove('flex');
  }

  const base = 'mt-2 px-4 py-2 text-xs rounded-xl transition-colors';
  errorActionBtn.className =
    presentation.actionTone === 'amber'
      ? `${base} bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold shadow-lg shadow-amber-500/20`
      : `${base} bg-indigo-600 hover:bg-indigo-500 text-white font-medium`;

  if (presentation.showAction && !showPrivateOptions) {
    errorActionBtn.textContent = presentation.actionLabel;
    errorActionBtn.classList.remove('hidden');
  } else {
    errorActionBtn.classList.add('hidden');
  }

  errorCard.classList.remove('hidden');
}

function renderMirrorBanner(repo: RepoData): void {
  const inspectionTarget =
    currentInspection && currentInspection.platform === repo.platform
      ? currentInspection.project
      : undefined;
  const mirror = findRepositoryMirror(
    repo.platform,
    repo.host || '',
    inspectionTarget || `${repo.owner}/${repo.repo}`,
    repo.description,
    repo.originalUrl || repo.mirrorUrl
  );

  currentMirror = mirror;

  if (!mirror) {
    mirrorBanner.classList.add('hidden');
    mirrorBanner.classList.remove('flex');
    mirrorSubtitle.textContent = '';
    mirrorSwitchBtn.textContent = 'Switch to Mirror →';
    return;
  }

  mirrorSubtitle.textContent = `A synchronized mirror exists on ${mirror.label}. Switch to inspect full community metrics and formatted weights.`;
  mirrorSwitchBtn.textContent = `Switch to Mirror (${mirror.target}) →`;
  mirrorBanner.classList.remove('hidden');
  mirrorBanner.classList.add('flex');
}

function renderDashboard(repo: RepoData): void {
  loadingSkeleton.classList.add('hidden');
  loadingSkeleton.classList.remove('flex');
  errorCard.classList.add('hidden');

  currentRepoData = repo;
  closeLanguageXray();
  closeRecentActivity();
  currentRepoIsPrivate = repo.isPrivate;
  renderMirrorBanner(repo);
  applyRepoVisibilityBadge(repoVisibility, currentRepoIsPrivate);
  applyPlatformBadge(repoPlatformBadge, repo.platform, repo.host);

  ownerAvatar.src = repo.avatarUrl;
  ownerAvatar.alt = `${repo.owner} avatar`;
  ownerLink.href = `${getPlatformBaseUrl(repo.platform, repo.host)}/${repo.owner}`;
  ownerLink.textContent = repo.owner;

  repoLink.href = repo.htmlUrl;
  repoLink.textContent = repo.repo;
  githubUrlBtn.href = repo.htmlUrl;
  viewPlatformLabel.textContent = `View on ${getPlatformLabel(repo.platform, repo.host)}`;

  repoDescription.textContent = repo.description || 'No description provided for this repository.';
  if (repo.homepage) {
    homepageLink.href = repo.homepage.startsWith('http') ? repo.homepage : `https://${repo.homepage}`;
    homepageLink.textContent = repo.homepage;
    homepageContainer.classList.remove('hidden');
    homepageContainer.classList.add('flex');
  } else {
    homepageContainer.classList.add('hidden');
    homepageContainer.classList.remove('flex');
  }

  const formattedSize = formatRepoSize(repo.sizeRawKb);
  const hasSize = repo.sizeRawKb > 0;
  const isArchiveStream = repo.sizeSource === 'stream';
  const estimatedPrefix = repo.isEstimatedSourceSize ? '~ ' : '';

  heroSizeValue.textContent = hasSize
    ? `${estimatedPrefix}${formattedSize.formattedString}`
    : isArchiveStream
      ? '📦 Stream Archive'
      : '—';
  heroSizeRaw.textContent = hasSize
    ? `(${formatNumber(repo.sizeRawKb)} KB raw)`
    : isArchiveStream
      ? '(Download .tar.gz below)'
      : repo.platform === 'gerrit'
        ? '(snapshot size not exposed by Gerrit)'
        : '(size requires an authenticated token)';

  if (repo.sizeSource === 'languages') {
    heroSizeNote.textContent = '(Calculated from source code languages)';
    heroSizeNote.classList.remove('hidden');
  } else if (repo.sizeSource === 'archive') {
    heroSizeNote.textContent = '(Calculated from archive snapshot)';
    heroSizeNote.classList.remove('hidden');
  } else if (isArchiveStream) {
    heroSizeNote.textContent = '(Chunked source archive stream; size not exposed)';
    heroSizeNote.classList.remove('hidden');
  } else {
    heroSizeNote.textContent = '';
    heroSizeNote.classList.add('hidden');
  }

  if (!hasSize) {
    weightBadge.textContent = 'Unknown ⚪ Weight';
    weightBadge.className =
      'px-3 py-1 rounded-full text-xs font-semibold bg-slate-800 text-slate-400 border border-slate-700';
  } else if (formattedSize.weightCategory === 'feather') {
    weightBadge.textContent = 'Feather 🪶 Weight';
    weightBadge.className =
      'px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20';
  } else if (formattedSize.weightCategory === 'light') {
    weightBadge.textContent = 'Light 🟢 Weight';
    weightBadge.className =
      'px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-500/30';
  } else if (formattedSize.weightCategory === 'medium') {
    weightBadge.textContent = 'Medium 🟡 Weight';
    weightBadge.className =
      'px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20';
  } else if (formattedSize.weightCategory === 'heavy') {
    weightBadge.textContent = 'Heavy 🟠 Weight';
    weightBadge.className =
      'px-3 py-1 rounded-full text-xs font-semibold bg-orange-500/15 text-orange-300 border border-orange-500/30';
  } else if (formattedSize.weightCategory === 'titan') {
    weightBadge.textContent = 'Titan 🔴 Weight';
    weightBadge.className =
      'px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30';
  } else if (formattedSize.weightCategory === 'blackHole') {
    weightBadge.textContent = 'Black Hole 🕳️💀 Weight';
    weightBadge.className =
      'px-3 py-1 rounded-full text-xs font-extrabold bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/40 animate-pulse shadow-md shadow-fuchsia-500/20';
  }

  gaugeBar.style.width = '0%';
  setTimeout(() => {
    gaugeBar.style.width = `${formattedSize.gaugePercentage}%`;
  }, 100);

  if (repo.platform === 'gerrit' || repo.sizeRawKb > 102400) {
    shallowCloneCmd.textContent = `git clone --depth 1 ${repo.shallowCloneUrl}`;
    shallowCloneBanner.classList.remove('hidden');
    shallowCloneBanner.classList.add('flex');
  } else {
    shallowCloneBanner.classList.add('hidden');
    shallowCloneBanner.classList.remove('flex');
  }

  statStars.textContent = formatNumber(repo.stars);
  statForks.textContent = formatNumber(repo.forks);
  statWatchers.textContent = formatNumber(repo.watchers ?? repo.stars);
  statIssues.textContent = formatNumber(repo.openIssues);
  renderCommitMetric(statCommits, statCommitsLabel, repo);
  renderCommunityHealth(repo, communityHealthElements);

  metaLicense.textContent = repo.license || 'No License';
  metaBranch.textContent = repo.defaultBranch || 'main';
  metaPushedLabel.textContent = repo.platform === 'gerrit' ? 'Last Commit' : 'Last Pushed';
  metaPushed.textContent = formatRelativeTime(repo.lastPushed);

  const projectAgeText = repo.projectAgeFormatted || formatProjectAge(repo.firstCommitDate);
  if (projectAgeText) {
    metaProjectAgeItem.classList.remove('hidden');
    metaProjectAgeItem.classList.add('flex');
    metaProjectAge.textContent = projectAgeText;
    metaProjectAge.title = repo.firstCommitDate || '';
    if (repo.firstCommitUrl) {
      metaProjectAge.href = repo.firstCommitUrl;
      metaProjectAge.className =
        'font-mono text-slate-100 underline underline-offset-2 hover:text-emerald-300 break-words';
    } else {
      metaProjectAge.removeAttribute('href');
      metaProjectAge.className = 'font-mono text-slate-100 break-words';
    }
  } else {
    metaProjectAgeItem.classList.add('hidden');
    metaProjectAgeItem.classList.remove('flex');
    metaProjectAge.textContent = '';
    metaProjectAge.removeAttribute('href');
    metaProjectAge.removeAttribute('title');
  }

  // Render ZIP Snapshot direct download and estimate
  const isGerrit = repo.platform === 'gerrit';
  const snapshotLabel = isGerrit ? 'Clean Snapshot (Download .tar.gz)' : 'Clean Snapshot (Download ZIP)';
  zipCardTitle.textContent = snapshotLabel;
  zipDescriptionText.textContent = isArchiveStream
    ? 'Streams only the latest raw source archive without Git history.'
    : 'Downloads only raw source files for the default branch without Git history.';
  downloadZipLabel.textContent = isGerrit ? 'Download .tar.gz ⚡' : 'Download ZIP ⚡';

  const zipSnapshot = estimateZipSnapshot(repo.sizeRawKb);
  const actualZipSizeKb =
    repo.zipSnapshotSizeKb && repo.zipSnapshotSizeKb > 0 ? repo.zipSnapshotSizeKb : null;
  const zipSizeDisplay = document.getElementById('zip-size-display');
  const zipSavingsBadge = document.getElementById('zip-savings-badge');
  const zipComparisonText = document.getElementById('zip-comparison-text');
  const downloadZipBtn = document.getElementById('download-zip-btn') as HTMLAnchorElement;

  if (zipSizeDisplay) {
    zipSizeDisplay.textContent = hasSize
      ? actualZipSizeKb
        ? formatRepoSize(actualZipSizeKb).formattedString
        : zipSnapshot.formattedZipSize
      : isArchiveStream
        ? '📦 Stream'
        : '—';
  }
  if (zipSavingsBadge) {
    if (currentRepoIsPrivate) {
      zipSavingsBadge.textContent = 'Private repository — authorized access';
    } else if (isArchiveStream) {
      zipSavingsBadge.textContent = 'Source stream archive';
    } else if (!hasSize) {
      zipSavingsBadge.textContent = 'Estimate unavailable';
    } else if (actualZipSizeKb) {
      zipSavingsBadge.textContent =
        repo.sizeSource === 'archive'
          ? 'Archive snapshot measured'
          : `${Math.min(
              99,
              Math.max(0, Math.round((1 - actualZipSizeKb / repo.sizeRawKb) * 100))
            )}% lighter — no Git history`;
    } else {
      zipSavingsBadge.textContent = `${zipSnapshot.savingsPercentage}% lighter — no Git history`;
    }
  }
  if (zipComparisonText) {
    if (currentRepoIsPrivate) {
      zipComparisonText.textContent = 'Private repository — use your platform token to download this snapshot.';
    } else if (isArchiveStream) {
      zipComparisonText.textContent = '📦 Source Stream Archive (Download .tar.gz below)';
    } else if (!hasSize) {
      zipComparisonText.textContent = isGerrit
        ? 'Snapshot size is not exposed by Gerrit.'
        : 'Repository size is unavailable without an authenticated token.';
    } else if (actualZipSizeKb) {
      zipComparisonText.textContent = `Measured ZIP snapshot size: ${formatRepoSize(
        actualZipSizeKb
      ).formattedString}`;
    } else {
      zipComparisonText.textContent = zipSnapshot.comparisonText;
    }
  }

  if (downloadZipBtn) {
    downloadZipBtn.href = repo.zipDownloadUrl;
  }

  if (repo.platform === 'github' && !currentRepoIsPrivate && hasSize) {
    const codeloadUrl = `https://codeload.github.com/${repo.owner}/${repo.repo}/zip/refs/heads/${repo.defaultBranch}`;
    fetch(codeloadUrl, { method: 'HEAD' })
      .then((res) => {
        const len = res.headers.get('content-length');
        if (len) {
          const bytes = parseInt(len, 10);
          if (!isNaN(bytes) && bytes > 0) {
            const zipKB = bytes / 1024;
            const formatted = formatRepoSize(zipKB);
            if (zipSizeDisplay) zipSizeDisplay.textContent = formatted.formattedString;
            const savings = Math.min(99, Math.max(0, Math.round((1 - zipKB / repo.sizeRawKb) * 100)));
            if (zipSavingsBadge) zipSavingsBadge.textContent = `${savings}% lighter — no Git history`;
          }
        }
      })
      .catch(() => {});
  }

  renderLanguages(repo);

  repoDashboard.classList.remove('hidden');
  repoDashboard.classList.add('flex');
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function closeRecentActivity(): void {
  recentActivityRequest += 1;
  recentActivityKind = null;
  recentActivityPanel.classList.add('hidden');
  recentActivityPanel.classList.remove('flex');
}

function renderRecentActivityItems(items: GitHubIssueActivity[], kind: 'issues' | 'prs'): void {
  if (items.length === 0) {
    recentActivityList.innerHTML = `<p class="py-4 text-center text-xs text-slate-500">No recent ${
      kind === 'issues' ? 'closed issues' : 'merged pull requests'
    } found.</p>`;
    return;
  }

  recentActivityList.innerHTML = items
    .map((item) => {
      const timestamp = item.closed_at || item.created_at;
      const author = item.user?.login ? `@${item.user.login}` : 'unknown author';
      return `
        <a href="${escapeHtml(item.html_url)}" target="_blank" rel="noopener noreferrer" class="group flex items-start gap-3 py-2.5 transition-colors hover:bg-indigo-500/5">
          <span class="shrink-0 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-400">#${item.number}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-xs font-semibold text-slate-200 group-hover:text-indigo-300">${escapeHtml(item.title)}</span>
            <span class="mt-0.5 block text-[10px] text-slate-500">${escapeHtml(author)} · ${escapeHtml(formatRelativeTime(timestamp))}</span>
          </span>
          <span class="shrink-0 text-slate-500 group-hover:text-indigo-300" aria-hidden="true">↗</span>
        </a>
      `;
    })
    .join('');
}

async function toggleRecentActivity(kind: 'issues' | 'prs'): Promise<void> {
  const repo = currentRepoData;
  if (!repo || repo.platform !== 'github' || !repo.issueMetrics) return;

  if (recentActivityKind === kind && !recentActivityPanel.classList.contains('hidden')) {
    closeRecentActivity();
    return;
  }

  recentActivityKind = kind;
  const requestId = ++recentActivityRequest;
  recentActivityTitle.textContent = kind === 'issues' ? 'Recent closed issues' : 'Recent merged pull requests';
  recentActivityList.innerHTML = '<p class="py-4 text-center text-xs text-slate-500">Loading recent activity…</p>';
  recentActivityPanel.classList.remove('hidden');
  recentActivityPanel.classList.add('flex');

  try {
    const items =
      kind === 'issues'
        ? await fetchRecentClosedIssues(repo.owner, repo.repo, 5)
        : await fetchRecentMergedPullRequests(repo.owner, repo.repo, 5);

    if (requestId !== recentActivityRequest || recentActivityKind !== kind) return;
    renderRecentActivityItems(items, kind);
  } catch {
    if (requestId !== recentActivityRequest || recentActivityKind !== kind) return;
    recentActivityList.innerHTML =
      '<p class="py-4 text-center text-xs text-rose-300">Unable to load recent activity right now.</p>';
  }
}

function renderLanguageXrayFiles(language: string): void {
  const query = languageXraySearch.value.trim().toLowerCase();
  const files = languageXrayFiles;
  const visibleFiles = query
    ? files.filter((file) => file.path.toLowerCase().includes(query))
    : files;
  const totalBytes = totalLanguageFileBytes(files);

  languageXraySubtitle.textContent = `Showing ${files.length} ${language} ${
    files.length === 1 ? 'file' : 'files'
  } — ${formatFileSize(totalBytes)} total`;

  if (files.length === 0) {
    languageXrayBody.innerHTML = `
      <div class="px-4 py-12 text-center">
        <p class="text-sm font-semibold text-slate-300">No ${escapeHtml(language)} files found</p>
        <p class="mt-1 text-xs text-slate-500">The repository tree did not contain files with a known ${escapeHtml(language)} extension.</p>
      </div>
    `;
    languageXraySummary.textContent = '0 files';
    return;
  }

  if (visibleFiles.length === 0) {
    languageXrayBody.innerHTML =
      '<p class="px-4 py-12 text-center text-xs text-slate-500">No file paths match your filter.</p>';
  } else {
    languageXrayBody.innerHTML = visibleFiles
      .map(
        (file) => `
          <a href="${escapeHtml(file.url)}" target="_blank" rel="noopener noreferrer" class="group flex items-center justify-between gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-indigo-500/10">
            <span class="min-w-0 truncate font-mono text-[11px] text-slate-300 group-hover:text-indigo-300 sm:text-xs">${escapeHtml(file.path)}</span>
            <span class="shrink-0 font-mono text-[10px] text-slate-500">${formatFileSize(file.size)}</span>
          </a>
        `,
      )
      .join('');
  }

  languageXraySummary.textContent = query
    ? `${visibleFiles.length} of ${files.length} files`
    : `${files.length} ${files.length === 1 ? 'file' : 'files'}`;
}

function closeLanguageXray(): void {
  languageXrayRequest += 1;
  languageXrayLanguage = null;
  languageXrayFiles = [];
  languageXrayModal.classList.add('hidden');
  languageXrayModal.classList.remove('flex');
  languageXraySearch.value = '';
}

async function openLanguageXray(language: string, repo: RepoData): Promise<void> {
  const requestId = ++languageXrayRequest;
  languageXrayLanguage = language;
  languageXrayFiles = [];
  languageXraySearch.value = '';
  languageXrayTruncated.classList.add('hidden');
  languageXrayTitle.textContent = `${language} Files in ${repo.owner}/${repo.repo}`;
  languageXraySubtitle.textContent = 'Loading repository tree…';
  languageXrayDot.style.backgroundColor = getLanguageColor(language);
  languageXraySummary.textContent = 'Loading…';
  languageXrayFooterLabel.textContent = 'Links open on the source platform';
  languageXrayBody.innerHTML = `
    <div class="flex items-center justify-center gap-3 py-14" role="status" aria-live="polite">
      <span class="inline-block h-5 w-5 animate-spin rounded-full border-2 border-slate-700 border-t-indigo-400"></span>
      <span class="text-xs font-mono text-slate-400">Loading ${escapeHtml(language)} files…</span>
    </div>
  `;
  languageXrayModal.classList.remove('hidden');
  languageXrayModal.classList.add('flex');

  try {
    const tree = await getLanguageFileTree(
      repo.platform,
      repo.host,
      repo.owner,
      repo.repo,
      repo.defaultBranch || 'main',
      getLanguageExtensions(language)
    );
    if (requestId !== languageXrayRequest || languageXrayLanguage !== language) return;

    languageXrayFiles = tree.files;
    languageXrayTruncated.classList.toggle('hidden', !tree.truncated);

    if (!tree.available) {
      languageXraySubtitle.textContent = 'Repository tree unavailable';
      languageXrayBody.innerHTML = `
        <div class="px-4 py-12 text-center">
          <p class="text-sm font-semibold text-slate-300">Could not load the repository tree</p>
          <p class="mt-1 text-xs text-slate-500">The source platform did not return a file tree for this repository.</p>
        </div>
      `;
      languageXraySummary.textContent = '0 files';
      return;
    }

    renderLanguageXrayFiles(language);
    languageXraySearch.focus();
  } catch (error) {
    if (requestId !== languageXrayRequest || languageXrayLanguage !== language) return;
    const message = error instanceof Error ? error.message : 'Unable to load repository tree.';
    languageXraySubtitle.textContent = 'Repository tree unavailable';
    languageXrayBody.innerHTML = `
      <div class="px-4 py-12 text-center">
        <p class="text-sm font-semibold text-rose-300">Could not load files</p>
        <p class="mt-1 text-xs text-slate-500">${escapeHtml(message)}</p>
      </div>
    `;
    languageXraySummary.textContent = '0 files';
  }
}

function renderLanguages(repo: RepoData): void {
  const breakdown = calculateLanguageBreakdown(repo.languages);
  languagesBar.innerHTML = '';
  languagesLegend.innerHTML = '';

  if (breakdown.length === 0) {
    languagesTotalCount.textContent = 'No language data';
    languagesBar.innerHTML = '<div class="w-full h-full bg-slate-800 rounded-full"></div>';
    languagesLegend.innerHTML = '<span class="text-slate-500 text-xs">No code language data detected for this repository.</span>';
    return;
  }

  languagesTotalCount.textContent = `${breakdown.length} ${breakdown.length === 1 ? 'language' : 'languages'}`;

  breakdown.forEach((lang) => {
    const inspectLanguage = () => openLanguageXray(lang.name, repo);

    const segment = document.createElement('div');
    segment.className =
      'h-full cursor-pointer transition-all duration-500 hover:opacity-80 first:rounded-l-full last:rounded-r-full';
    segment.style.width = `${lang.percentage}%`;
    segment.style.backgroundColor = lang.color;
    segment.title = `${lang.name}: ${lang.formattedPercentage} — click to inspect files`;
    segment.setAttribute('role', 'button');
    segment.setAttribute('tabindex', '0');
    segment.setAttribute('aria-label', `Inspect ${lang.name} files`);
    segment.addEventListener('click', inspectLanguage);
    segment.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        inspectLanguage();
      }
    });
    languagesBar.appendChild(segment);

    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className =
      'flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-slate-300 font-medium transition-colors hover:bg-slate-800/70 hover:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40';
    badge.title = `Inspect ${lang.name} files`;
    badge.innerHTML = `
      <span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background-color: ${lang.color}"></span>
      <span class="truncate">${escapeHtml(lang.name)}</span>
      <span class="text-slate-500 text-[11px] font-mono ml-auto">${lang.formattedPercentage}</span>
    `;
    badge.addEventListener('click', inspectLanguage);
    languagesLegend.appendChild(badge);
  });
}

init();
