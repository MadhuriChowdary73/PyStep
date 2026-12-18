# Binary search: find a target in a sorted list by repeatedly halving the search range.
numbers = [2, 5, 8, 12, 16, 23, 38, 56, 72, 91]
target = 23


def binary_search(items, wanted):
    low = 0
    high = len(items) - 1
    while low <= high:
        mid = (low + high) // 2
        if items[mid] == wanted:
            return mid
        elif items[mid] < wanted:
            low = mid + 1
        else:
            high = mid - 1
    return -1


position = binary_search(numbers, target)
print("Looking for", target)
print("Found at index:", position)
