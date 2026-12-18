# A deliberate bug: the loop reads one position past the end of the list.
scores = [70, 85, 90]
total = 0
for i in range(len(scores) + 1):
    total = total + scores[i]
print("Total:", total)
