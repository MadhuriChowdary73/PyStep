# LeetCode-style: only the method below is traced, using the test case you pick.
# 3Sum: find all unique triplets that add up to zero (two-pointer technique).
class Solution:
    def threeSum(self, nums: List[int]) -> List[List[int]]:
        nums.sort()
        n = len(nums)
        found = set()
        for i in range(n):
            if i > 0 and nums[i - 1] == nums[i]:
                continue
            j = i + 1
            k = n - 1
            while j < k:
                total = nums[i] + nums[j] + nums[k]
                if total < 0:
                    j += 1
                elif total > 0:
                    k -= 1
                else:
                    found.add((nums[i], nums[j], nums[k]))
                    j += 1
                    k -= 1
                    while j < k and nums[j] == nums[j - 1]:
                        j += 1
                    while j < k and nums[k] == nums[k + 1]:
                        k -= 1
        return [list(t) for t in found]
