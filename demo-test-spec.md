# DEMO-101: Manage a Personal Task List

## User story

As a person organizing everyday tasks, I want to manage a list of todos so that I can keep track of what needs to be done.

## Description

The TodoMVC demo provides a simple task list. People can add tasks, mark them complete, view tasks by status, and clear completed tasks. The list should make the remaining active task count clear.

## Acceptance criteria

1. A person can add a task by entering its name. The new task appears in the list as active, and the active task count updates.
2. A person can mark an active task complete and can change it back to active. The task's completed state and active task count stay in sync.
3. A person can view all tasks, only active tasks, or only completed tasks. Each view shows the matching tasks.
4. A person can clear completed tasks without removing active tasks.
5. When no tasks match the selected view, the list communicates that there are no matching tasks.

## Product context

- Application: [TodoMVC demo](https://demo.playwright.dev/todomvc)
- Environment: Public demo site
- Credentials: None

## Notes

- This file describes the requested behavior; it intentionally contains no test cases.
- The public demo site may change independently of this story.
