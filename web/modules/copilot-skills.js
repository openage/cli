const skillNamePattern = /^[a-z0-9][a-z0-9-]{0,47}$/

export const normalizeCopilotSkill = (skill) => {
    if (!skill || typeof skill !== 'object' || Array.isArray(skill)) {
        return { ok: false, error: 'A skill must be an object.' }
    }

    const name = String(skill.name || '').trim().toLowerCase()
    const description = String(skill.description || '').trim()
    const instructions = String(skill.instructions || '').trim()
    if (!skillNamePattern.test(name)) {
        return { ok: false, error: 'Use a skill name with 1-48 letters, numbers, or hyphens; it must start with a letter or number.' }
    }
    if (!description) return { ok: false, error: 'Enter a skill description.' }
    if (!instructions) return { ok: false, error: 'Enter skill instructions.' }

    return { ok: true, skill: { name, description, instructions } }
}

export const validateCopilotSkillList = (skills) => {
    if (skills == null) return []
    if (!Array.isArray(skills)) throw new Error('Folder metadata copilot.skills must be an array.')

    const names = new Set()
    return skills.map((skill, index) => {
        const normalized = normalizeCopilotSkill(skill)
        if (!normalized.ok) throw new Error(`Invalid folder skill ${index + 1}: ${normalized.error}`)
        if (names.has(normalized.skill.name)) throw new Error(`Folder skills contain a duplicate name: ${normalized.skill.name}.`)
        names.add(normalized.skill.name)
        return normalized.skill
    })
}

export const mergeCopilotSkillSets = (groups) => {
    const skillsByName = new Map()
    for (const group of groups) {
        for (const skill of validateCopilotSkillList(group.skills)) {
            skillsByName.set(skill.name, { ...skill, sourcePath: group.path })
        }
    }
    return [...skillsByName.values()]
}

export const getCopilotSkillQuery = (text, cursor = String(text || '').length) => {
    const beforeCursor = String(text || '').slice(0, cursor)
    const match = beforeCursor.match(/^\s*\/([a-z0-9-]*)$/i)
    if (!match) return null
    return {
        start: match[0].lastIndexOf('/'),
        end: cursor,
        query: match[1].toLowerCase()
    }
}

export const resolveCopilotSkillCommand = (text, skills) => {
    const message = String(text || '')
    const match = message.match(/^\s*\/([a-z0-9][a-z0-9-]*)(?:\s+|$)/i)
    if (!match) return { skill: null, prompt: message }

    const skill = (skills || []).find((candidate) => candidate.name === match[1].toLowerCase())
    return skill
        ? { skill, prompt: message.slice(match[0].length).trim() }
        : { skill: null, prompt: message }
}
