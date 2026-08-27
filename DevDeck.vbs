Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\bruno\DevDeck"
WshShell.Run """C:\Users\bruno\DevDeck\node_modules\electron\dist\electron.exe"" ""C:\Users\bruno\DevDeck""", 0, False

