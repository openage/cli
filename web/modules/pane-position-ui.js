import { tablerIcon } from './tabler-icons.js'

const paneOptions = [
    {
        position: 'left',
        label: 'Left',
        icon: 'layout-panel-left'
    },
    {
        position: 'middle',
        label: 'Middle',
        icon: 'layout-panel-center'
    },
    {
        position: 'right',
        label: 'Right',
        icon: 'layout-panel-right'
    },
    {
        position: 'bottom',
        label: 'Bottom',
        icon: 'layout-panel'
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
        button.innerHTML = tablerIcon(option.icon)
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
