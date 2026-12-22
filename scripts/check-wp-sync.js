#!/usr/bin/env node
/**
 * check-wp-sync.js — Checks Wikipedia:Signs_of_AI_writing for updates
 * against src/wp-sync-meta.json.
 *
 * Usage:
 *   node scripts/check-wp-sync.js
 *   node scripts/check-wp-sync.js --fail-on-diff
 *   node scripts/check-wp-sync.js --json
 */

const fs = require('fs');
const path = require('path');

const META_PATH = path.join(__dirname, '..', 'src', 'wp-sync-meta.json');
const USER_AGENT = 'humanizer-v2-sync/2.0 (https://github.com/melihkarasu/humanizer-v2)';

async function fetchLatestRevision(pageTitle) {
  const apiUrl =
    'https://en.wikipedia.org/w/api.php?action=query&prop=revisions' +
    `&titles=${encodeURIComponent(pageTitle)}` +
    '&rvprop=ids|timestamp|comment&format=json';

  const res = await fetch(apiUrl, {
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!res.ok) {
    throw new Error(`Wikipedia API returned HTTP ${res.status}`);
  }
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {});
  if (!pages.length || !pages[0].revisions?.length) {
    throw new Error(`No revision found for ${pageTitle}`);
  }
  return pages[0].revisions[0];
}

function writeGitHubOutputs(outputs) {
  const outputFile = process.env.GITHUB_OUTPUT;
  if (!outputFile) return;
  const lines = Object.entries(outputs).map(([k, v]) => `${k}=${String(v).replace(/\r?\n/g, ' ')}`);
  fs.appendFileSync(outputFile, `${lines.join('\n')}\n`, 'utf8');
}

async function main() {
  const args = process.argv.slice(2);
  const failOnDiff = args.includes('--fail-on-diff');
  const jsonOutput = args.includes('--json');

  const meta = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
  const latest = await fetchLatestRevision(meta.page);
  const changed = Number(latest.revid) !== Number(meta.revid);
  const diffUrl = `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(meta.page)}&diff=${latest.revid}&oldid=${meta.revid}`;

  const result = {
    page: meta.page,
    changed,
    old_revid: meta.revid,
    new_revid: latest.revid,
    old_timestamp: meta.timestamp,
    new_timestamp: latest.timestamp,
    comment: latest.comment || '',
    diff_url: diffUrl,
  };

  writeGitHubOutputs({
    changed,
    old_revid: result.old_revid,
    new_revid: result.new_revid,
    new_timestamp: result.new_timestamp,
    comment: result.comment,
    diff_url: result.diff_url,
  });

  if (jsonOutput) {
    console.log(JSON.stringify(result, null, 2));
  } else if (changed) {
    console.log(
      `UPDATE AVAILABLE: ${meta.page} moved from revid ${meta.revid} (${meta.timestamp}) to ${latest.revid} (${latest.timestamp}).`,
    );
    if (latest.comment) console.log(`Latest edit summary: ${latest.comment}`);
    console.log(`Diff: ${diffUrl}`);
  } else {
    console.log(`UP TO DATE: ${meta.page} is synced at revid ${meta.revid} (${meta.timestamp}).`);
  }

  if (changed && failOnDiff) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`WP sync check failed: ${err.message}`);
  process.exit(1);
});
