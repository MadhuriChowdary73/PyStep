# Fibonacci with memoization: a dictionary remembers answers we already computed.
memo = {}


def fib(n):
    if n in memo:
        return memo[n]
    if n < 2:
        result = n
    else:
        result = fib(n - 1) + fib(n - 2)
    memo[n] = result
    return result


value = fib(6)
print("fib(6) =", value)
print("Cached:", memo)
