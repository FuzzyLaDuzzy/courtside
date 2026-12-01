import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ScoreNumber from './ScoreNumber.vue'

const positions = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll('.score-digit').map((d) => Number((d.element as HTMLElement).style.getPropertyValue('--pos')))

describe('ScoreNumber', () => {
  it('shows the number as plain text', () => {
    const wrapper = mount(ScoreNumber, { props: { value: 108 } })
    expect(wrapper.text()).toBe('108')
    expect(mount(ScoreNumber, { props: { value: null } }).text()).toBe('–')
  })

  it('rolls each digit forward and shows the points scored', async () => {
    const wrapper = mount(ScoreNumber, { props: { value: 98 } })
    expect(positions(wrapper)).toEqual([9, 8])
    await wrapper.setProps({ value: 101 })
    expect(wrapper.text()).toBe('101')
    // hundreds appear, tens roll 9 -> 0 forward (10), ones 8 -> 1 forward (11)
    expect(positions(wrapper)).toEqual([1, 10, 11])
    expect(wrapper.find('.score-gain').attributes('data-gain')).toBe('+3')
  })

  it('shows no points when a score is corrected down', async () => {
    const wrapper = mount(ScoreNumber, { props: { value: 52 } })
    await wrapper.setProps({ value: 50 })
    expect(positions(wrapper)).toEqual([5, 0])
    expect(wrapper.find('.score-gain').exists()).toBe(false)
  })
})
