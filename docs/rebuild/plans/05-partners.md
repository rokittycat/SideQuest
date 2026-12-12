# Profiles and Partner Quests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Optional profiles, and partner activations that run as quests.

**Spec:** [../specs/05-partners.md](../specs/05-partners.md)

## Global Constraints

Follow [the partner quests plan](../../superpowers/plans/2026-12-12-partner-quests.md). In a rebuild, profiles (`/profile`, profile rules, profile SQL) are built in its Tasks 1 to 4 too, and the schema is written as one migration, `0003_partner.sql`, with nothing to drop.

## Review Focus

As listed in that plan.

---

### Task 1: Execute the partner quests plan
- [ ] Profile rules, switches by age (16: personalised quests, location; 18: partner offers), consent log, "My data" and delete, then the plan's five tasks in order.
