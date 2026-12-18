# LeetCode-style: only the method below is traced, using the test case you pick.
# Two Sum: return the indexes of the two numbers that add up to target.
class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        seen = {}
        for i, value in enumerate(nums):
            need = target - value
            if need in seen:
                return [seen[need], i]
            seen[value] = i
        return []
