import test from 'node:test'
import assert from 'node:assert/strict'
import {
    getCopilotSkillQuery,
    mergeCopilotSkillSets,
    normalizeCopilotSkill,
    resolveCopilotSkillCommand,
    validateCopilotSkillList
} from '../web/modules/copilot-skills.js'

test('folder skill sets inherit parent skills and child definitions override by name', () => {
    const skills = mergeCopilotSkillSets([
        {
            path: '$content',
            skills: [
                { name: 'review', description: 'Parent review', instructions: 'Parent instructions' },
                { name: 'summarize', description: 'Summarize', instructions: 'Summarize details' }
            ]
        },
        {
            path: '$content/system',
            skills: [{ name: 'REVIEW', description: 'Child review', instructions: 'Child instructions' }]
        }
    ])

    assert.deepEqual(skills, [
        { name: 'review', description: 'Child review', instructions: 'Child instructions', sourcePath: '$content/system' },
        { name: 'summarize', description: 'Summarize', instructions: 'Summarize details', sourcePath: '$content' }
    ])
})

test('skill names and required fields are validated before saving', () => {
    assert.deepEqual(normalizeCopilotSkill({
        name: 'Review-JSON',
        description: 'Review JSON',
        instructions: 'Check the structure.'
    }), {
        ok: true,
        skill: { name: 'review-json', description: 'Review JSON', instructions: 'Check the structure.' }
    })
    assert.equal(normalizeCopilotSkill({
        name: '../unsafe',
        description: 'Review JSON',
        instructions: 'Check the structure.'
    }).ok, false)
    assert.throws(() => validateCopilotSkillList([
        { name: 'review', description: 'First', instructions: 'Check it.' },
        { name: 'REVIEW', description: 'Duplicate', instructions: 'Check it too.' }
    ]), /duplicate name/i)
})

test('slash commands expose folder skill suggestions and resolve a selected skill', () => {
    const skills = [{ name: 'review', description: 'Review JSON', instructions: 'Check the structure.' }]
    assert.deepEqual(getCopilotSkillQuery('/rev', 4), { start: 0, end: 4, query: 'rev' })
    assert.equal(getCopilotSkillQuery('Please /rev', 11), null)
    assert.deepEqual(resolveCopilotSkillCommand('/review Check this file', skills), {
        skill: skills[0],
        prompt: 'Check this file'
    })
    assert.equal(resolveCopilotSkillCommand('/missing Check this file', skills).skill, null)
})
