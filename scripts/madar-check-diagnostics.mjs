#!/usr/bin/env node
// Run: node scripts/madar-check-diagnostics.mjs <full sha>. Requires Actions:read and Checks:read.
// Reports the six push workflows on the Madar branch. Never prints logs, annotations or token values.
import { pathToFileURL } from 'node:url';

const repo = 'halavhrb-core/hrb-engine';
const branch = 'hrb-phase3-orchestration';
const base = 'https://api.github.com/repos/' + repo;
export const workflows = [
  'HRB Canonical CI', 'HRB Security CI', 'HRB Execution Pulse',
  'HRB Brand Identity Cleanup', 'HRB Playwright acceptance', 'HRB Security and Tenant CI',
];

class DiagnosticError extends Error {}
function safeError(e) {
  return e instanceof DiagnosticError ? e.message : 'unavailable';
}

function outcome(item) {
  const values = ['success','failure','cancelled','skipped','neutral','timed_out','action_required',
    'startup_failure','stale','queued','in_progress','waiting','requested','pending'];
  const status = item.conclusion ?? item.status;
  return values.includes(status) ? status : 'unknown';
}

export async function inspect(sha, { token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN, fetcher = fetch } = {}) {
  if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/i.test(sha)) throw new DiagnosticError('expected_full_commit_sha');
  if (!token || !token.trim()) throw new DiagnosticError('set_GH_TOKEN_or_GITHUB_TOKEN');
  sha = sha.toLowerCase();
  async function pages(path, key, query = {}) {
    const results = [];
    // Reconstruct URLs ourselves. No credentials in the URL or forwarded to another host.
    for (let page = 1; page <= 100; page++) {
      const url = new URL(base + path);
      url.search = new URLSearchParams({ ...query, per_page: '100', page: String(page) });
      const res = await fetcher(url, {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token.trim() },
      });
      if (!res.ok) throw new DiagnosticError('http_' + Number(res.status));
      const data = await res.json();
      const items = key ? data[key] : data;
      if (!Array.isArray(items)) throw new DiagnosticError('unexpected_response');
      results.push(...items);
      if (!/rel="next"/.test(res.headers.get('link') || '')) {
        if (key && data.total_count > results.length) throw new DiagnosticError('partial_response');
        return results;
      }
    }
    throw new DiagnosticError('pagination_limit');
  }

  async function inspectJob(job) {
    const steps = job.steps ?? [];
    const result = {
      id: job.id, outcome: outcome(job),
      runner: steps.some(s => s.started_at && s.conclusion !== 'skipped') ? 'steps_started'
        : job.runner_id > 0 ? 'assigned' : 'unknown',
      cause: 'unverified', billing: 'unverified',
    };
    if (['success','skipped','neutral'].includes(result.outcome)) return result;
    const prefix = base + '/check-runs/';
    const id = job.check_run_url?.startsWith(prefix) ? job.check_run_url.slice(prefix.length) : '';
    if (!/^\d+$/.test(id)) return { ...result, error: 'no_verified_check_run' };
    try {
      const annotations = await pages('/check-runs/' + id + '/annotations');
      result.annotationCount = annotations.length;
      const messages = annotations.filter(a => a.annotation_level === 'failure')
        .map(a => String(a.message).replace(/\s+/g,' ').trim());
      const match = pattern => messages.some(m => pattern.test(m));
      if (result.runner !== 'steps_started' && match(/^The job was not started because (?:the account is locked due to a billing issue|recent account payments have failed or your spending limit needs to be increased)/i)) {
        result.billing = 'block_reported_for_this_run';
        result.cause = 'billing_or_spending_limit';
        result.runner = 'job_not_started';
      } else if (match(/^The hosted runner (?:encountered an error|lost communication)|^The runner has received a shutdown signal|^The self-hosted runner .* lost communication/i)) {
        result.cause = 'runner_error_reported';
      } else if (steps.some(s => s.conclusion === 'failure')) {
        result.cause = 'workflow_step_failed';
      }
    } catch (e) { result.error = safeError(e); }
    return result;
  }

  const runs = await pages('/actions/runs', 'workflow_runs', { head_sha: sha, branch, event: 'push' });
  const checks = [];
  for (const name of workflows) {
    const run = runs.filter(r => r.name === name && r.head_sha === sha && r.head_branch === branch &&
      r.event === 'push' && Number.isSafeInteger(r.id)).sort((a,b) => b.id - a.id)[0];
    if (!run) { checks.push({name, outcome:'not_found'}); continue; }
    const check = {name, runId:run.id, outcome:outcome(run), url:'https://github.com/'+repo+'/actions/runs/'+run.id, jobs:[]};
    checks.push(check);
    try {
      const jobs = await pages('/actions/runs/' + run.id + '/jobs', 'jobs', {filter:'latest'});
      for (const job of jobs) {
        if (job.run_id !== run.id || job.head_sha !== sha || !Number.isSafeInteger(job.id)) {
          throw new DiagnosticError('job_identity_mismatch');
        }
        check.jobs.push(await inspectJob(job));
      }
      if (!jobs.length) check.error = 'no_jobs_returned';
    } catch (e) { check.error = safeError(e); }
  }
  return {repo, branch, sha, checks, allPassed:checks.every(c => c.outcome === 'success' && !c.error &&
    c.jobs.every(j => !j.error && j.outcome === 'success'))};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const report = await inspect(process.argv.length === 3 ? process.argv[2] : undefined);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.allPassed ? 0 : 1;
  } catch (e) {
    console.error(safeError(e));
    process.exitCode = 2;
  }
}
