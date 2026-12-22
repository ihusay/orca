// The fixed, trusted Ultraplan reader. Plain ES2018 with no dependencies, served as reader.js under a
// strict script-src 'self' policy. It renders all plan and reviewer text with textContent only.
// The parts share one function scope; each is embedded with String.raw, so none may contain backticks.
import { ULTRAPLAN_READER_COMMENTS } from './ultraplan-reader-comments'
import { ULTRAPLAN_READER_CORE } from './ultraplan-reader-core'
import { ULTRAPLAN_READER_EDIT } from './ultraplan-reader-edit'
import { ULTRAPLAN_READER_INLINE } from './ultraplan-reader-inline'
import { ULTRAPLAN_READER_PAINT } from './ultraplan-reader-paint'
import { ULTRAPLAN_READER_RENDER } from './ultraplan-reader-render'
import { ULTRAPLAN_READER_SESSION } from './ultraplan-reader-session'
import { ULTRAPLAN_READER_VERSIONS } from './ultraplan-reader-versions'

export const ULTRAPLAN_READER_SCRIPT = [
  "(function () {\n'use strict';",
  ULTRAPLAN_READER_CORE,
  ULTRAPLAN_READER_RENDER,
  ULTRAPLAN_READER_COMMENTS,
  ULTRAPLAN_READER_EDIT,
  ULTRAPLAN_READER_PAINT,
  ULTRAPLAN_READER_INLINE,
  ULTRAPLAN_READER_VERSIONS,
  ULTRAPLAN_READER_SESSION,
  '})();\n'
].join('\n')
