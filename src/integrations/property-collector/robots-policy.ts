export interface RobotsRule {
  allow: boolean;
  path: string;
}

export interface RobotsPolicyDecision {
  allowed: boolean;
  reason: string;
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

/**
 * Evaluate the robots.txt rules for the product token used by the public-page
 * collector. Matching follows the longest matching path rule; Allow wins ties.
 * Wildcards (*) and a terminal end marker ($) are supported.
 */
export function evaluateRobotsPolicy(
  body: string,
  target: URL,
  userAgent = "AvitoContentStudio",
): RobotsPolicyDecision {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | undefined;
  let hasRules = false;

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.split("#", 1)[0]?.trim() ?? "";
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (key === "user-agent") {
      if (!current || hasRules) {
        current = { agents: [], rules: [] };
        groups.push(current);
        hasRules = false;
      }
      if (value) current.agents.push(value.toLowerCase());
      continue;
    }

    if ((key === "allow" || key === "disallow") && current) {
      // An empty Disallow means no restriction; an empty Allow is a no-op.
      if (value) current.rules.push({ allow: key === "allow", path: value });
      hasRules = true;
    }
  }

  const token = userAgent.toLowerCase();
  const matchingAgentTokens = groups.flatMap(group => group.agents)
    .filter(agent => agent !== "*" && token.startsWith(agent));
  const mostSpecificAgent = matchingAgentTokens.sort((a, b) => b.length - a.length)[0];
  // The most-specific product token wins; repeated groups for that exact token
  // are combined, while less-specific prefixes do not leak extra restrictions.
  const selected = mostSpecificAgent
    ? groups.filter(group => group.agents.includes(mostSpecificAgent))
    : groups.filter(group => group.agents.includes("*"));
  if (!selected.length) return { allowed: true, reason: "robots.txt contains no rules for this user-agent." };

  const requestTarget = target.pathname + target.search;
  const matching = selected.flatMap(group => group.rules).flatMap(rule => {
    const terminal = rule.path.endsWith("$");
    const rawPattern = terminal ? rule.path.slice(0, -1) : rule.path;
    const expression = rawPattern
      .split("*")
      .map(part => part.replace(/[|\\{}()[\]^$+?.]/g, "\\$&"))
      .join(".*");
    let regex: RegExp;
    try {
      regex = new RegExp("^" + expression + (terminal ? "$" : ""));
    } catch {
      return [];
    }
    if (!regex.test(requestTarget)) return [];
    return [{ ...rule, specificity: [...rawPattern].filter(char => char !== "*").length }];
  }).sort((a, b) => b.specificity - a.specificity || Number(b.allow) - Number(a.allow));

  const strongest = matching[0];
  return !strongest || strongest.allow
    ? { allowed: true, reason: "robots.txt permits the requested path." }
    : { allowed: false, reason: `robots.txt disallows ${requestTarget} for ${userAgent}.` };
}
