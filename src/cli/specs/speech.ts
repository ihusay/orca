import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '#shared/cli/cli-argument-boundary'

export const SPEECH_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['speech', 'openai-key', 'status'],
    summary: 'Show whether this host has an OpenAI key for cloud voice dictation',
    usage: 'orca speech openai-key status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech openai-key status --json']
  },
  {
    path: ['speech', 'openai-key', 'set'],
    summary: 'Save the OpenAI key cloud voice dictation uses on this host, read from stdin',
    usage: 'orca speech openai-key set [--json] < key-file',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Reads the key from stdin so it never lands in shell history or a process list.',
      'The host that runs dictation seals it, so a headless `orca serve` host can use it.'
    ],
    examples: [
      'printf %s "$OPENAI_API_KEY" | orca speech openai-key set',
      '$env:OPENAI_API_KEY | orca speech openai-key set'
    ]
  },
  {
    path: ['speech', 'openai-key', 'clear'],
    summary: 'Remove the OpenAI key cloud voice dictation uses on this host',
    usage: 'orca speech openai-key clear [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech openai-key clear']
  },
  {
    path: ['speech', 'server', 'status'],
    summary: 'Show the OpenAI-compatible server voice dictation can use on this host',
    usage: 'orca speech server status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech server status']
  },
  {
    path: ['speech', 'server', 'set'],
    summary: 'Save an OpenAI-compatible server for voice dictation on this host',
    usage: 'orca speech server set --url <base-url> --model <name> [--key-stdin] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'url', 'model', 'key-stdin'],
    notes: [
      'Text shows while you speak when the server also has a /realtime transcription socket.',
      '--key-stdin reads the key from stdin so it never lands in shell history or a process list.'
    ],
    examples: ['orca speech server set --url https://example.com/v1 --model my-model']
  },
  {
    path: ['speech', 'server', 'clear'],
    summary: 'Remove the OpenAI-compatible voice dictation server from this host',
    usage: 'orca speech server clear [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech server clear']
  },
  {
    path: ['speech', 'terms', 'list'],
    summary: 'List the words voice dictation is told to expect in every project on this host',
    usage: 'orca speech terms list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech terms list']
  },
  {
    path: ['speech', 'terms', 'add'],
    summary: 'Add words voice dictation should spell your way, in every project on this host',
    usage: 'orca speech terms add <term>... [--heard-as <text>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'term', 'heard-as'],
    positionalArgs: ['term'],
    variadicPositional: true,
    repeatableFlags: ['term'],
    notes: [
      'Quote a term with spaces.',
      '--heard-as also replaces what dictation writes instead; it takes exactly one term.'
    ],
    examples: [
      'orca speech terms add Helios worktree "Claude Code"',
      'orca speech terms add Helios --heard-as Hilary'
    ]
  },
  {
    path: ['speech', 'terms', 'remove'],
    summary: 'Remove words from the dictation dictionary every project on this host uses',
    usage: 'orca speech terms remove <term>... [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'term'],
    positionalArgs: ['term'],
    variadicPositional: true,
    repeatableFlags: ['term'],
    examples: ['orca speech terms remove Helios']
  },
  {
    path: ['speech', 'cleanup', 'status'],
    summary: 'Show whether an AI agent tidies dictated text on this host, and which one',
    usage: 'orca speech cleanup status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech cleanup status']
  },
  {
    path: ['speech', 'cleanup', 'on'],
    summary: 'Let an AI agent fix punctuation, numbers and spoken corrections in dictated text',
    usage: 'orca speech cleanup on [--agent <id>] [--custom-command] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'agent', 'custom-command'],
    booleanFlags: ['custom-command'],
    notes: [
      '--custom-command also agrees to the command that replaces the agent on this host, if one is set.',
      'Sends the text, your dictation words and your instructions to the agent, never audio. Text lands a few seconds later.',
      'The first time, --agent names the agent `orca speech cleanup status` shows, which agrees to sending it text.',
      'Applies to paired phones and browsers that dictate through this host.'
    ],
    examples: ['orca speech cleanup on --agent claude']
  },
  {
    path: ['speech', 'cleanup', 'off'],
    summary: 'Insert dictated text as heard, without an AI agent',
    usage: 'orca speech cleanup off [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech cleanup off']
  },
  {
    path: ['speech', 'model', 'list'],
    summary: 'List the speech models this host can dictate with',
    usage: 'orca speech model list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca speech model list']
  },
  {
    path: ['speech', 'model', 'use'],
    summary: 'Dictate with this speech model on this host, turning dictation on',
    usage: 'orca speech model use <model-id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'model'],
    positionalArgs: ['model'],
    examples: ['orca speech model use openai-gpt-live-transcribe']
  }
]
