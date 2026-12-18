import binarySearch from './examples/binary_search.py?raw'
import bubbleSort from './examples/bubble_sort.py?raw'
import factorial from './examples/factorial.py?raw'
import fibonacci from './examples/fibonacci.py?raw'
import bfs from './examples/bfs.py?raw'
import linkedList from './examples/linked_list.py?raw'
import errorDemo from './examples/error_demo.py?raw'
import threeSum from './examples/three_sum.py?raw'
import twoSum from './examples/two_sum.py?raw'

export interface Example {
  id: string
  title: string
  blurb: string
  code: string
  /** Function-test examples (LeetCode style) come with sample cases. */
  cases?: { args: string; expected: string }[]
}

export const EXAMPLES: Example[] = [
  { id: 'binary-search', title: 'Binary search', blurb: 'Halve a sorted list until the target is found.', code: binarySearch },
  { id: 'bubble-sort', title: 'Bubble sort', blurb: 'Swap neighbours until the list is sorted.', code: bubbleSort },
  { id: 'factorial', title: 'Factorial (recursion)', blurb: 'Watch the call stack grow and unwind.', code: factorial },
  { id: 'fibonacci', title: 'Fibonacci (memoized)', blurb: 'A dictionary remembers earlier answers.', code: fibonacci },
  { id: 'bfs', title: 'Breadth-first search', blurb: 'Explore a graph with a queue.', code: bfs },
  { id: 'linked-list', title: 'Reverse a linked list', blurb: 'Re-point each node, one at a time.', code: linkedList },
  {
    id: 'three-sum', title: '3Sum (LeetCode style)', blurb: 'Two pointers over a sorted list. Test cases pick the input.', code: threeSum,
    cases: [
      { args: '[-1, 0, 1, 2, -1, -4]', expected: '[[-1, -1, 2], [-1, 0, 1]]' },
      { args: '[0, 1, 1]', expected: '[]' },
      { args: '[0, 0, 0]', expected: '[[0, 0, 0]]' },
    ],
  },
  {
    id: 'two-sum', title: 'Two Sum (LeetCode style)', blurb: 'A dictionary remembers numbers already seen.', code: twoSum,
    cases: [
      { args: '[2, 7, 11, 15], 9', expected: '[0, 1]' },
      { args: '[3, 2, 4], 6', expected: '[1, 2]' },
      { args: '[3, 3], 6', expected: '[0, 1]' },
    ],
  },
  { id: 'error-demo', title: 'Runtime error demo', blurb: 'See how a crash is shown.', code: errorDemo },
]

export const DEFAULT_EXAMPLE = EXAMPLES[0]
