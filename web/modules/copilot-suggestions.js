const genericSuggestions = [
    {
        label: 'Explain this workspace',
        prompt: 'Give me a concise overview of this workspace and its main folders.'
    },
    {
        label: 'Review changed files',
        prompt: 'Show the changed workspace files and summarize the most important changes.'
    },
    {
        label: 'Validate a JSON file',
        prompt: 'Help me validate a workspace JSON file. Ask me which file if I have not specified one.'
    }
]

export const getCopilotSuggestions = (fileContext) => {
    const path = String(fileContext?.path || '').replace(/\\/g, '/').trim()
    if (!path) return genericSuggestions

    const target = JSON.stringify(path)
    if (fileContext.section === 'specs' || path.startsWith('specs/')) {
        return [
            {
                label: 'Explain this spec',
                prompt: `Explain the test specification at ${target}, including its request, checks, and placeholders.`
            },
            {
                label: 'Run this test',
                prompt: `Run the test specification at ${target} and summarize the result.`
            },
            {
                label: 'Review its assertions',
                prompt: `Review the validations in ${target} for gaps or likely errors. Suggest improvements without editing the file.`
            }
        ]
    }

    if (fileContext.section === 'data' || path.startsWith('data/')) {
        return [
            {
                label: 'Explain this file',
                prompt: `Explain the structure and purpose of ${target}.`
            },
            {
                label: 'Validate its schema',
                prompt: `Validate ${target} against its configured schema and summarize any errors.`
            },
            {
                label: 'Review local changes',
                prompt: `Review the local changes to ${target} and explain what changed.`
            }
        ]
    }

    if (fileContext.section === 'assets' || path.startsWith('assets/')) {
        return [
            {
                label: 'Find related references',
                prompt: `Find workspace references to ${target} and explain how it is used.`
            },
            {
                label: 'Review local changes',
                prompt: `Review the local changes to ${target} and explain what changed.`
            },
            {
                label: 'Suggest next steps',
                prompt: `Based on the workspace references to ${target}, suggest useful next steps.`
            }
        ]
    }

    return [
        {
            label: 'Explain this file',
            prompt: `Explain the purpose and structure of ${target}.`
        },
        {
            label: 'Review this file',
            prompt: `Review ${target} for potential issues and suggest improvements without editing it.`
        },
        {
            label: 'Find related references',
            prompt: `Find workspace references to ${target} and explain how they relate.`
        }
    ]
}
