# Flaky test report

Outcome: the maintainer of REPO_URL knows which tests fail at random.

Mode: bounty. Reward: 2 OUSD on Tempo, one winner takes all.

Deliverable: flaky.md, at most 15 rows: test name, failures out of 5 runs, first error line.

Judging: accepted if every box below is yes; the first entry that passes wins.

Acceptance:
- [ ] the full test suite ran 5 times on the default branch
- [ ] every test that failed at least once is listed
- [ ] it names the commit it ran

Time box: doable within 40 minutes. This task opens every week from a project schedule (tag src-recurring).
