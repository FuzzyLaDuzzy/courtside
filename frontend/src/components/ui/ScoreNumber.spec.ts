import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ScoreNumber from './ScoreNumber.vue'

const sliding = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll('.score-digit').map((column) => ({
    now: column.find('.score-digit-now').text(),
    old: column.find('.score-digit-old').exists() ? column.find('.score-digit-old').attributes('data-digit') : null,
    down: column.classes('is-down'),
  }))

describe('ScoreNumber', () => {
  it('shows the number as plain text, with nothing moving at first', () => {
    const wrapper = mount(ScoreNumber, { props: { value: 108 } })
    expect(wrapper.text()).toBe('108')
    expect(wrapper.findAll('.is-new')).toHaveLength(0)
    expect(mount(ScoreNumber, { props: { value: null } }).text()).toBe('–')
  })

  it('slides the digits that changed and shows the points scored', async () => {
    const wrapper = mount(ScoreNumber, { props: { value: 98 } })
    await wrapper.setProps({ value: 101 })
    expect(wrapper.text()).toBe('101') // the digits sliding out aren't text
    expect(sliding(wrapper)).toEqual([
      { now: '1', old: '', down: false }, // a new hundreds column slides in
      { now: '0', old: '9', down: false },
      { now: '1', old: '8', down: false },
    ])
    expect(wrapper.find('.score-gain').attributes('data-gain')).toBe('+3')
  })

  it('leaves unchanged digits alone', async () => {
    const wrapper = mount(ScoreNumber, { props: { value: 102 } })
    await wrapper.setProps({ value: 104 })
    expect(sliding(wrapper).map((c) => c.old)).toEqual([null, null, '2'])
  })

  it('slides the other way, without points, when a score is corrected down', async () => {
    const wrapper = mount(ScoreNumber, { props: { value: 52 } })
    await wrapper.setProps({ value: 50 })
    expect(sliding(wrapper)[1]).toEqual({ now: '0', old: '2', down: true })
    expect(wrapper.find('.score-gain').exists()).toBe(false)
  })

  it('drops the old digit once it has slid out', async () => {
    const wrapper = mount(ScoreNumber, { props: { value: 7 } })
    await wrapper.setProps({ value: 9 })
    await wrapper.find('.score-digit-old').trigger('animationend')
    expect(wrapper.find('.score-digit-old').exists()).toBe(false)
  })
})
