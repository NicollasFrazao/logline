# Agent playbooks

Playbooks tailored to this repository. The generic ones the scaffold offers were removed: a
playbook that says nothing specific to this code is noise an agent has to read past.

| Agent | Use it for |
| --- | --- |
| [Architect specialist](./architect-specialist.md) | Placing new code in a layer, designing a port, writing an ADR |
| [Code reviewer](./code-reviewer.md) | Reviewing a diff against the layer rules, the doc-comment rules and the gate |
| [Test writer](./test-writer.md) | Unit, feature and contract tests, and keeping coverage at or above 80% |

Every playbook assumes the reader has read [`development-conventions.md`](../docs/development-conventions.md).
