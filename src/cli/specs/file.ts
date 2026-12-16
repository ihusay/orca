import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const FILE_OPEN_SYMLINK_HINT =
  "Check where symlinks or Windows junctions lead. To open a trusted file outside the host's allowed directories, select it yourself in the desktop app on that host."

export const FILE_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['file', 'host'],
    summary: 'Serve a live HTML page or static folder on the orcad web server',
    rootHelp: {
      section: 'Files',
      summary: 'Create a temporary live HTML preview link on orcad'
    },
    usage:
      'orca file host [<path>] [--entry <file>] [--folder] [--download <file>] [--cite] [--worktree <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'path', 'entry', 'folder', 'download', 'cite', 'worktree'],
    positionalArgs: ['path'],
    notes: [
      'Anyone who can reach orcad with the link can view the page. Each page load renews the one-hour timeout. Restarting orcad revokes all links.',
      'A single file includes statically referenced assets beneath its directory. Pass --folder to also share its whole parent folder, so the page can fetch sibling files such as JSON at runtime. A folder shares its supported static files. Use a dedicated output folder with relative URLs.',
      'Pass --download <file> to let the page offer exactly one extra non-HTML file (such as a .zip) as a browser download. Only that file is granted, sent as an attachment of any size; it must sit inside the hosted folder and not be a symlink. Link it from the page with <a href="orca.zip" download>. Other files keep the normal allow-list, and the grant expires or is revoked with the link.',
      'Pass --cite to let reviewers select text in each served HTML page and attach comments, as Cite does in chat. orcad injects the comment tool into the page when it serves it, and saves comments as JSON beside the page (index.html.comment.json for index.html). This is the only mode where a preview link writes to disk: it creates or updates those sidecar files, never anything else. Pages that forbid inline scripts with their own Content-Security-Policy cannot load the tool.',
      'Run `orca file host --download <file>` without a path for a direct download link: it serves only that one non-HTML file as an attachment (no page, no sibling files), cannot combine with --entry or --folder, and expires or is revoked like any link.',
      'Pass --entry for a folder without index.html, index.htm or a single HTML file. Use ./ for cwd-relative paths. Remote calls require --worktree.'
    ],
    examples: [
      'orca file host ./report.html',
      'orca file host ./app/index.html --folder',
      'orca file host ./index.html --download ./orca.zip',
      'orca file host --download ./orca.zip',
      'orca file host ./report.html --cite',
      'orca file host ./dist --entry charts.html --json'
    ]
  },
  {
    path: ['file', 'host-list'],
    summary: 'List active preview URLs and expiration times on this server',
    rootHelp: {
      section: 'Files',
      summary: 'List active HTML preview links'
    },
    usage: 'orca file host-list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca file host-list']
  },
  {
    path: ['file', 'unhost'],
    summary: 'Revoke an HTML preview link immediately',
    rootHelp: {
      section: 'Files',
      summary: 'Revoke an HTML preview link'
    },
    usage: 'orca file unhost <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    positionalArgs: ['id'],
    examples: ['orca file unhost <id>']
  },
  {
    path: ['file', 'open'],
    summary:
      'Open a file as a tab in its worktree without changing your view; --focus brings you to it',
    rootHelp: {
      section: 'Files',
      summary: 'Open a file as a tab, view stays put (--focus brings you to it)'
    },
    usage:
      'orca file open <path> [--line <n> [--column <n>]] [--worktree <selector>] [--focus] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'path', 'line', 'column', 'worktree', 'focus'],
    positionalArgs: ['path'],
    notes: [
      '--line and --column use 1-based positions; --column requires --line. Without --focus, the position is applied when you select the file. Markdown opens in source view for positioning. Older hosts open the file without positioning.',
      'The file opens as a tab in that worktree without changing what you are looking at, even in the worktree on screen. --focus brings you to it; agents should pass --focus only when the user asked to see the file.',
      'The path may be relative to the selected worktree or an absolute path inside that worktree. A leading ./ or ../ resolves from the current directory locally. When --worktree is omitted, local CLI calls infer the current Orca worktree from cwd.',
      FILE_OPEN_SYMLINK_HINT,
      'A server with no app window (`orca serve`, orcad) cannot open tabs, so this fails with renderer_unavailable and opens nothing.'
    ],
    examples: [
      'orca file open src/App.tsx',
      'orca file open src/App.tsx --line 42 --column 7 --focus',
      'orca file open --path docs/readme.md --worktree active --focus'
    ]
  },
  {
    path: ['file', 'diff'],
    summary:
      'Open a file diff as a tab in its worktree without changing your view; --focus brings you to it',
    rootHelp: {
      section: 'Files',
      summary: 'Open a file diff as a tab, view stays put (--focus brings you to it)'
    },
    usage: 'orca file diff <path> [--staged] [--worktree <selector>] [--focus] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'path', 'staged', 'worktree', 'focus'],
    positionalArgs: ['path'],
    notes: [
      'The file opens as a tab in that worktree without changing what you are looking at, even in the worktree on screen. --focus brings you to it; agents should pass --focus only when the user asked to see the file.',
      'Diffs default to unstaged changes. Pass --staged to open the staged source-control diff.',
      'The path may be relative to the selected worktree or an absolute path inside that worktree. A leading ./ or ../ resolves from the current directory locally.'
    ],
    examples: [
      'orca file diff src/App.tsx',
      'orca file diff --path package.json --staged --worktree branch:feature'
    ]
  },
  {
    path: ['file', 'open-changed'],
    summary:
      'Open all git-changed files as tabs without changing your view; --focus brings you to them',
    rootHelp: {
      section: 'Files',
      summary: 'Open changed files as tabs, view stays put (--focus brings you there)'
    },
    usage:
      'orca file open-changed [--mode edit|diff|both] [--worktree <selector>] [--focus] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'mode', 'worktree', 'focus'],
    notes: [
      'The files open as tabs in that worktree without changing what you are looking at, even in the worktree on screen. --focus brings you to them; agents should pass --focus only when the user asked to see the files.',
      'For v1, changed files come from git status for the selected worktree.',
      'The default mode is diff. Edit mode skips deleted files because there is no file to open.'
    ],
    examples: [
      'orca file open-changed',
      'orca file open-changed --mode both',
      'orca file open-changed --mode diff --worktree active'
    ]
  }
]
