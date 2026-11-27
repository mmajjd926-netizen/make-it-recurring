# Weekly dependency check

Outcome: the maintainer of REPO_URL knows every outdated or vulnerable dependency before it bites.

Mode: bounty. Reward: 2 OUSD on Tempo, one winner takes all.

Deliverable: deps.md, one table of at most 30 rows: package, current, latest, advisory id if any.

Judging: accepted if every box below is yes; the first entry that passes wins.

Acceptance:
- [ ] it lists the output of `npm outdated` and `npm audit` run on the default branch today
- [ ] each advisory row links to its advisory page
- [ ] it names the commit it checked

Time box: doable within 30 minutes. This task opens every week from a project schedule (tag src-recurring).
