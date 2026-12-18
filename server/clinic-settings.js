import { bad } from './util.js'

export function workingHours(value) {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/
  if (!value || !time.test(value.start || '') || !time.test(value.end || '') || value.end <= value.start) {
    throw bad('Choose valid working hours with the end after the start')
  }
  return { start: value.start, end: value.end }
}
