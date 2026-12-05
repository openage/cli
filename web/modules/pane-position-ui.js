const paneOptions = [
    {
        position: 'left',
        label: 'Left',
        icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M4 4h4v16H4z" fill="currentColor" opacity=".3" stroke="none"/>'
    },
    {
        position: 'middle',
        label: 'Middle',
        icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 3v18M16 3v18"/><path d="M9 4h6v16H9z" fill="currentColor" opacity=".3" stroke="none"/>'
    },
    {
        position: 'right',
        label: 'Right',
        icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/><path d="M16 4h4v16h-4z" fill="currentColor" opacity=".3" stroke="none"/>'
    },
    {
        position: 'bottom',
        label: 'Bottom',
        icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 15h18"/><path d="M4 16h16v4H4z" fill="currentColor" opacity=".3" stroke="none"/>'
    }
]

export const createPanePositionControl = ({ label, position, onChange }) => {
    let selectedPosition = position
    const buttons = new Map()
    const group = document.createElement('div')
    group.className = 'pane-position-buttons'
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', `${label} pane position`)

    const feedback = document.createElement('span')
    feedback.className = 'pane-position-feedback'
    feedback.setAttribute('aria-live', 'polite')

    const updateSelection = () => {
        for (const [option, button] of buttons) {
            button.setAttribute('aria-pressed', String(option === selectedPosition))
            button.classList.toggle('is-active', option === selectedPosition)
        }
    }

    for (const option of paneOptions) {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'pane-position-button'
        button.dataset.panePosition = option.position
        button.title = `Move ${label} to the ${option.label.toLowerCase()} pane`
        button.setAttribute('aria-label', `${option.label} pane`)
        button.setAttribute('aria-pressed', String(option.position === selectedPosition))
        button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${option.icon}</svg>`
        button.addEventListener('click', async () => {
            if (option.position === selectedPosition) return
            for (const item of buttons.values()) item.disabled = true
            feedback.textContent = ''
            try {
                await onChange(option.position)
                selectedPosition = option.position
                updateSelection()
            } catch (error) {
                feedback.textContent = error instanceof Error ? error.message : 'Unable to save pane position.'
                updateSelection()
            } finally {
                for (const item of buttons.values()) item.disabled = false
            }
        })
        buttons.set(option.position, button)
        group.append(button)
    }

    group.append(feedback)

    return {
        element: group,
        setPosition: (nextPosition) => {
            selectedPosition = nextPosition
            updateSelection()
        }
    }
}
