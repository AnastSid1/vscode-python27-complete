# -*- coding: utf-8 -*-
# Python 2.7 school problems test file.  Run with:  Python 2.7: Run File
# (Some lines are INTENTIONALLY "bad" so the extension can flag / fix them.)
import sys

print "γεια σου"                       # Python 2 print statement + Greek
x = input("γεια τι κανεις ")           # try typing Greek text, e.g.  καλα   (safe input returns the string)
print "x =", x, type(x).__name__
n = input("Δώσε αριθμό: ")             # a number still works (5 -> int)
print "n * 2 =", n * 2
name = raw_input("Δώσε όνομα: ")       # the right way to read text
print "Γεια σου", name
for i in xrange(3):                     # xrange exists only in Python 2
    print i,
print
if 1 <> 2:                              # <> is valid in Python 2.7
    print "1 <> 2 ειναι αληθες"
try:
    int("abc")
except ValueError, e:                   # Python 2 except syntax
    print "ValueError:", e
print 5 / 2                             # integer division -> 2 (not 2.5)
print 5.0 / 2                           # 2.5
print(1, 2)                             # prints a TUPLE in Python 2: (1, 2)
word = "γεια"
print "len('γεια') =", len(word)         # bytes in Python 2 (8), not 4 characters
print "len literal:", len("γεια"), "| upper of byte string:", "γεια".upper()   # wrong for Greek in Python 2
print "unicode len =", len(word.decode("utf-8")), "(4 characters)"
print u"Ελληνικά".upper().encode("utf-8")
print "sys.version_info[:2] =", sys.version_info[:2]
print "sys.getdefaultencoding() =", sys.getdefaultencoding()
print "__name__ =", __name__
print "ΟΛΑ ΤΑ ΤΕΣΤ ΤΕΛΕΙΩΣΑΝ"
