import assert from 'node:assert/strict'
import test from 'node:test'
import { calculate } from '../src/calculate.ts'

test('evaluate only decimal arithmetic with native precedence and parentheses', () => {
  for (const [expression, value] of [
    ['(18 + 12) * 2.5 - 5', '70'],
    ['0.1+0.2', '0.3'],
    ['-7 + 8 / 4 * 3', '-1'],
    ['10 - 4 - 1', '5'],
    ['128 / 8 / 2', '8'],
    ['.5 * -(3 + 4)', '-3.5'],
    ['\t(+2.50 + .50)\n/ -3', '-1'],
    ['(1 / 3) * 3', '1'],
    ['-0.00000000', '0'],
    ['1000000000000 - 0.00000001', '999999999999.99999999'],
  ])
    assert.deepEqual(calculate(expression), { value, rounded: false })
})
test('round only at the end, to eight decimal places with ties away from zero', () => {
  for (const [expression, value] of [
    ['1/3', '0.33333333'],
    ['2/3', '0.66666667'],
    ['-1/200000000', '-0.00000001'],
    ['1.99999999 + 1/200000000', '2'],
    ['-1 / 1000000000000', '0'],
  ])
    assert.deepEqual(calculate(expression), { value, rounded: true })
})
test('reject unsupported syntax, markup, non-ASCII digits, extra input, and zero divisors', () => {
  for (const expression of [
    '',
    '  ',
    '1 +',
    '+',
    '1/0',
    '2 / (1 - 1)',
    '2 % 3',
    '1e5',
    'Infinity',
    'NaN',
    '0x10',
    '2**3',
    '--5',
    '2(3)',
    '(1)(2)',
    '()',
    '1 2',
    '1+2)',
    '(1+2',
    '1.2.3',
    '4//2',
    '1/*2*/',
    '√4',
    '１８',
    'Math.sin(5)',
    'alert(1)',
    '1; private_info',
    '2 + "3"',
    '1\u0000',
  ])
    assert.throws(
      () => calculate(expression),
      (e) => e instanceof Error && !e.message.includes('private_info'),
    )
})
test('enforce arithmetic and complexity bounds before returning values', () => {
  for (const expression of [
    '1'.padStart(257),
    '0.123456789',
    '.000000000',
    '1000000000001',
    '1000000000000 * 2 / 2',
    '-1000000000000 - 1',
    '('.repeat(17) + '1' + ')'.repeat(17),
    '1+'.repeat(65) + '1',
  ])
    assert.throws(() => calculate(expression))
  assert.equal(calculate('('.repeat(16) + '1' + ')'.repeat(16)).value, '1')
  assert.equal(calculate('1+'.repeat(64) + '1').value, '65')
  assert.equal(calculate('1'.padStart(256)).value, '1')
})
