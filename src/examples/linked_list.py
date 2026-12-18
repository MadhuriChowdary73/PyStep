# Reverse a singly linked list by re-pointing each node's `next`.
class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next


head = Node(1, Node(2, Node(3)))

previous = None
current = head
while current is not None:
    following = current.next
    current.next = previous
    previous = current
    current = following

head = previous

values = []
node = head
while node is not None:
    values.append(node.value)
    node = node.next
print("Reversed:", values)
