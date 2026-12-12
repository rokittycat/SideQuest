// Static checks for plpgsql bodies (function and do blocks). See supabase/SQL.md.

// Comments and string literals would confuse the word matching.
const strip = (sql) => sql.replace(/--[^\n]*/g, ' ').replace(/'(?:[^']|'')*'/g, "''")

const KEYWORDS = new Set(['on', 'where', 'set', 'join', 'using', 'left', 'inner', 'order', 'group', 'limit', 'for', 'loop', 'into', 'and', 'returning', 'as'])

function bodies(sql) {
  return [...sql.matchAll(/\$\$([\s\S]*?)\$\$/g)].map((m) => strip(m[1])).filter((b) => /\bbegin\b/i.test(b))
}

function variables(body) {
  const declare = body.match(/\bdeclare\b([\s\S]*?)\bbegin\b/i)?.[1] ?? ''
  return new Set(declare.split(';').map((d) => d.trim().split(/\s+/)[0]?.toLowerCase()).filter(Boolean))
}

// An `if` ends at its first `then`, so a bare `case ... then` cuts the condition short.
function bareCaseInIf(body) {
  const found = []
  for (const m of body.matchAll(/(?<!end )\b(?:els)?if\b(?! not exists| exists \w+ )/gi)) {
    let depth = 0
    for (const t of body.slice(m.index + m[0].length).matchAll(/\(|\)|\bthen\b|\bcase\b|;/gi)) {
      const word = t[0].toLowerCase()
      if (word === '(') depth++
      else if (word === ')') depth--
      else if (depth === 0) {
        if (word === 'case') found.push('a case expression inside an if condition needs parentheses')
        if (word !== ';' || depth === 0) break
      }
    }
  }
  return found
}

function shadowedAliases(body) {
  const vars = variables(body)
  return [...body.matchAll(/\b(?:from|join|update)\b(?=\s+(?:only\s+)?[a-z_]+(?:\((?:[^()]|\([^()]*\))*\))?\s+(?:as\s+)?([a-z_][a-z0-9_]*)\b)/gi)]
    .map((m) => m[1].toLowerCase())
    .filter((alias) => !KEYWORDS.has(alias) && vars.has(alias))
    .map((alias) => `table alias "${alias}" is also a variable: the column reference becomes ambiguous`)
}

export function sqlPitfalls(sql) {
  return bodies(sql).flatMap((b) => [...bareCaseInIf(b), ...shadowedAliases(b)])
}

/** Bare DELETE or UPDATE in the latest definition of each function; `migrations` in order. */
export function unfilteredWrites(migrations) {
  const latest = new Map()
  for (const sql of migrations) {
    for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([a-z_0-9]+)\s*\([\s\S]*?\$\$([\s\S]*?)\$\$/gi)) {
      latest.set(m[1], strip(m[2]))
    }
  }
  return [...latest].flatMap(([name, body]) =>
    body
      .split(';')
      .map((st) => st.match(/(?:^|\bbegin\b|\bthen\b|\bloop\b|\belse\b)\s*((?:delete\s+from|update)\s+[a-z_0-9]+[\s\S]*)$/i)?.[1])
      .filter((st) => st && !/\bwhere\b/i.test(st))
      .map((st) => `${name}: ${st.trim().replace(/\s+/g, ' ').slice(0, 40)} has no where`),
  )
}
