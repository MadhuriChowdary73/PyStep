# Bubble sort: repeatedly swap neighbouring items that are out of order.
data = [5, 2, 9, 1, 6]


def bubble_sort(items):
    n = len(items)
    for end in range(n - 1, 0, -1):
        swapped = False
        for i in range(end):
            if items[i] > items[i + 1]:
                items[i], items[i + 1] = items[i + 1], items[i]
                swapped = True
        if not swapped:
            break
    return items


result = bubble_sort(data)
print("Sorted:", result)
