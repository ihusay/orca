# Ultraplan

This discovery stub loads the version-matched guide from the Orca executable used for this session.

Before you implement an approved plan, collect its current review round first. The guide
explains how.

## Plan writing rules

- Focus on the target design, not chat-history status logs or "already verified" preambles.
- Never format decisions as an FAQ (`Q1`/`Q2`) or put a decision table at the top: fold
  settled choices naturally into the body, and place any unsettled open questions at the
  very end of the plan.
- Never draw ASCII box-and-arrow diagrams in Ultraplan: use structured tables in the plan
  and render real SVG diagrams inline in the chat reply (`orca-chat-visuals`).
- When referencing commands, address targets, or message/enum types, break them into clear
  tables explaining each item's purpose, sync/async behavior, trigger/wake mechanics, and
  constraints.

<!-- shared: resolver -->

## Load the version-matched guide before running Orca commands

```text
ORCA skills get orca-ultraplan
```

<!-- shared: no-guessing -->
