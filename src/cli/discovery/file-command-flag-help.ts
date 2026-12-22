// File focus differs from terminal create's shared --focus help.
const FILE_OPEN_FOCUS_HELP =
  "--focus                Bring the user to the file (switches Orca's window to its worktree)"

export const FILE_COMMAND_FLAG_HELP: Record<string, Record<string, string>> = {
  'file host': {
    entry: '--entry <file>         HTML entry page relative to the hosted folder',
    cite: '--cite                Let reviewers comment on selected text; saves <page>.comment.json beside each served page',
    download:
      '--download <file>      Non-HTML file to offer as a download: an extra file beside the page, or alone (no <path>) for a direct link',
    ultraplan:
      '--ultraplan           Publish a Markdown plan (<path> or --stdin) as a persistent review link with comments and Live Share',
    stdin: '--stdin               Read the --ultraplan plan from stdin',
    title: "--title <text>         Review title; defaults to the plan's first level-one heading",
    session:
      '--session <id>         Orca session that owns the review; defaults to ORCA_AGENT_SESSION_ID',
    revises:
      '--revises <review-id>  Publish as the next version of this review; reviewers can switch versions'
  },
  'file collect': {
    session: '--session <id>         Only look for the review in this Orca session'
  },
  'file ultraplan-list': {
    open: '--open                 Only reviews not yet collected',
    sessions: '--sessions <n>         Search the n most recently active sessions (default 20)',
    session: '--session <id>         Only search this Orca session'
  },
  'file open': {
    line: '--line <n>             Cursor line (1-based)',
    column: '--column <n>           Cursor column (1-based; requires --line)',
    focus: FILE_OPEN_FOCUS_HELP
  },
  'file diff': {
    focus: FILE_OPEN_FOCUS_HELP
  },
  'file open-changed': {
    focus: FILE_OPEN_FOCUS_HELP
  }
}
