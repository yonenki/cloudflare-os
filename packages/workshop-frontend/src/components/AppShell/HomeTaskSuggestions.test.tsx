// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HomeTaskSuggestions from './HomeTaskSuggestions'

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('HomeTaskSuggestions', () => {
  let root: Root | undefined
  let container: HTMLDivElement | undefined

  afterEach(() => {
    act(() => root?.unmount())
    container?.remove()
  })

  it('seeds an AI consultation example without starting a business workflow', () => {
    const onPick = vi.fn()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    act(() => root!.render(
      <HomeTaskSuggestions onPick={onPick} />,
    ))

    const button = [...container.querySelectorAll('button')]
      .find((candidate) => candidate.textContent?.includes('証憑漏れを確認する'))
    expect(button).toBeDefined()
    act(() => button!.click())

    expect(onPick).toHaveBeenCalledOnce()
    expect(onPick.mock.calls[0][0]).toContain('証憑不足対応リスト')
  })
})
