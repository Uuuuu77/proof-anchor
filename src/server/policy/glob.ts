// Pure glob matcher used by every policy rule.
// `**` crosses directories, `*` stays inside one path segment, `?` matches one non-slash character.
// A leading `**/` also matches zero directories, so `**/*.md` matches `README.md`.
export function globToRegExp(glob: string): RegExp {
  let out = '^'
  let i = 0
  while (i < glob.length) {
    const char = glob[i]
    if (char === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          out += '(?:.*/)?'
          i += 3
          continue
        }
        out += '.*'
        i += 2
        continue
      }
      out += '[^/]*'
      i += 1
      continue
    }
    if (char === '?') {
      out += '[^/]'
      i += 1
      continue
    }
    out += char.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    i += 1
  }
  out += '$'
  return new RegExp(out)
}

const cache = new Map<string, RegExp>()

export function matchesGlob(path: string, glob: string): boolean {
  let pattern = cache.get(glob)
  if (!pattern) {
    pattern = globToRegExp(glob)
    cache.set(glob, pattern)
  }
  return pattern.test(path)
}

export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '')
}
