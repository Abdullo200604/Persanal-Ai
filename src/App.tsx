import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Send, Heart, MoreVertical, Paperclip, Smile, User, MessageCircle, LogIn, LogOut, Settings, UserCircle, Moon, Sun } from "lucide-react";
import { chatWithPersona } from "@/src/lib/gemini";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { auth, db, signIn, signOut, handleFirestoreError, OperationType } from "@/src/lib/firebase";
import { onAuthStateChanged, User as FirebaseUser } from "firebase/auth";
import { collection, addDoc, query, orderBy, onSnapshot, doc, setDoc, getDoc, getDocFromServer, writeBatch, getDocs } from "firebase/firestore";

interface Message {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: number;
}

type Persona = "jasmina" | "abdulloh";

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [persona, setPersona] = useState<Persona>("jasmina");
  const [isDarkMode, setIsDarkMode] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Dark mode effect
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [isDarkMode]);

  // Test connection to Firestore
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if(error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    }
    testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
      
      if (currentUser) {
        const userRef = doc(db, "users", currentUser.uid);
        try {
          const userDoc = await getDoc(userRef);
          if (userDoc.exists()) {
            const data = userDoc.data();
            if (data.preferredPersona) {
              setPersona(data.preferredPersona);
            }
          } else {
            await setDoc(userRef, {
              uid: currentUser.uid,
              email: currentUser.email,
              displayName: currentUser.displayName,
              photoURL: currentUser.photoURL,
              createdAt: Date.now(),
              preferredPersona: "jasmina"
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${currentUser.uid}`);
        }
      } else {
        setMessages([]);
      }
    });
    return () => unsubscribe();
  }, []);

  // Messages listener
  useEffect(() => {
    if (!user || !isAuthReady) return;

    const messagesRef = collection(db, "users", user.uid, "personas", persona, "messages");
    const q = query(messagesRef, orderBy("timestamp", "asc"));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgs: Message[] = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as Message));
      
      if (msgs.length === 0) {
        // Initial greeting if no history
        const initialMsg: Message = {
          id: "initial",
          role: "model",
          text: persona === "jasmina" ? "Salom... Nihoyat yozdingmi? 🙂" : "Salom... Qalaysan? Seni kutayotgan edim. 😎",
          timestamp: Date.now()
        };
        setMessages([initialMsg]);
      } else {
        setMessages(msgs);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/personas/${persona}/messages`);
    });

    return () => unsubscribe();
  }, [user, isAuthReady, persona]);

  // Scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isLoading]);

  const handlePersonaChange = async (newPersona: Persona) => {
    setPersona(newPersona);
    if (user) {
      const userRef = doc(db, "users", user.uid);
      try {
        await setDoc(userRef, { preferredPersona: newPersona }, { merge: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
      }
    }
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading || !user) return;

    const userText = input.trim();
    setInput("");
    setIsLoading(true);

    const messagesRef = collection(db, "users", user.uid, "personas", persona, "messages");
    const timestamp = Date.now();

    try {
      await addDoc(messagesRef, {
        role: "user",
        text: userText,
        timestamp,
        userId: user.uid
      });

      const history = messages.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      }));

      const response = await chatWithPersona(userText, persona, history);
      
      await addDoc(messagesRef, {
        role: "model",
        text: response || "...",
        timestamp: Date.now(),
        userId: user.uid
      });

    } catch (error) {
      console.error("Chat error:", error);
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/personas/${persona}/messages`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearChat = async () => {
    if (!user || !window.confirm("Haqiqatan ham hamma xabarlarni o'chirib tashlamoqchimisiz?")) return;
    
    const messagesRef = collection(db, "users", user.uid, "personas", persona, "messages");
    try {
      const snapshot = await getDocs(messagesRef);
      const batch = writeBatch(db);
      
      snapshot.docs.forEach((doc) => {
        batch.delete(doc.ref);
      });
      
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/personas/${persona}/messages`);
    }
  };

  if (!isAuthReady) {
    return (
      <div className="flex items-center justify-center h-screen bg-background">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
          className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full"
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-background p-6 text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md space-y-6"
        >
          <div className="relative inline-block">
            <Avatar className="w-24 h-24 border-4 border-primary/10 mx-auto">
              <AvatarImage src="https://picsum.photos/seed/jasmina/200" />
              <AvatarFallback>JS</AvatarFallback>
            </Avatar>
            <Heart className="absolute -bottom-2 -right-2 w-8 h-8 text-primary fill-primary animate-pulse" />
          </div>
          <h1 className="text-3xl font-serif font-bold text-foreground">Jasmina & Abdulloh</h1>
          <p className="text-muted-foreground">
            Sirdoshingiz bilan suhbatlashish uchun tizimga kiring. Ular sizni sog'inib kutmoqda...
          </p>
          <Button onClick={signIn} size="lg" className="w-full rounded-full gap-2 text-lg h-14">
            <LogIn className="w-5 h-5" /> Google orqali kirish
          </Button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[100dvh] max-w-2xl mx-auto bg-background font-sans shadow-2xl overflow-hidden relative">
      {/* Header */}
      <header className="flex items-center justify-between p-4 border-b bg-background/95 backdrop-blur-md sticky top-0 z-20 shrink-0">
        <div className="flex items-center gap-3">
          <Avatar className="w-10 h-10 border-2 border-primary/20">
            <AvatarImage src={persona === "jasmina" ? "https://picsum.photos/seed/jasmina/200" : "https://picsum.photos/seed/abdulloh/200"} />
            <AvatarFallback>{persona === "jasmina" ? "JS" : "AB"}</AvatarFallback>
          </Avatar>
          <div>
            <h1 className="font-semibold text-lg flex items-center gap-1">
              {persona === "jasmina" ? "Jasmina" : "Abdulloh"} <Badge variant="secondary" className="text-[10px] h-4 px-1 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border-none">online</Badge>
            </h1>
            <p className="text-xs text-muted-foreground italic">Sizni sog'indi...</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-secondary/50 rounded-full p-1 mr-1">
            <Button 
              onClick={() => handlePersonaChange("jasmina")} 
              variant={persona === "jasmina" ? "default" : "ghost"} 
              size="sm" 
              className="rounded-full h-7 px-3 text-[10px]"
            >
              Jasmina
            </Button>
            <Button 
              onClick={() => handlePersonaChange("abdulloh")} 
              variant={persona === "abdulloh" ? "default" : "ghost"} 
              size="sm" 
              className="rounded-full h-7 px-3 text-[10px]"
            >
              Abdulloh
            </Button>
          </div>
          <Button onClick={() => setIsDarkMode(!isDarkMode)} variant="ghost" size="icon" className="rounded-full text-muted-foreground" title="Mavzuni o'zgartirish">
            {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </Button>
          <Button onClick={handleClearChat} variant="ghost" size="icon" className="rounded-full text-muted-foreground hover:text-destructive" title="Chatni tozalash">
            <MessageCircle className="w-5 h-5" />
          </Button>
          <Button onClick={signOut} variant="ghost" size="icon" className="rounded-full text-muted-foreground hover:text-destructive" title="Chiqish">
            <LogOut className="w-5 h-5" />
          </Button>
        </div>
      </header>

      {/* Chat Area */}
      <ScrollArea className="flex-1 p-4 bg-background/50">
        <div className="flex flex-col gap-4">
          <AnimatePresence initial={false}>
            {messages.map((message) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.2 }}
                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div className="flex flex-col gap-1 max-w-[85%]">
                  <div
                    className={`${
                      message.role === "user"
                        ? "chat-bubble-user"
                        : "chat-bubble-jasmina"
                    }`}
                  >
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.text}</p>
                  </div>
                  <span className="text-[10px] text-muted-foreground px-1 self-end">
                    {new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          {isLoading && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex justify-start"
            >
              <div className="chat-bubble-jasmina flex gap-1 items-center py-3">
                <motion.div
                  animate={{ scale: [1, 1.2, 1] }}
                  transition={{ repeat: Infinity, duration: 1 }}
                  className="w-1.5 h-1.5 bg-muted-foreground rounded-full"
                />
                <motion.div
                  animate={{ scale: [1, 1.2, 1] }}
                  transition={{ repeat: Infinity, duration: 1, delay: 0.2 }}
                  className="w-1.5 h-1.5 bg-muted-foreground rounded-full"
                />
                <motion.div
                  animate={{ scale: [1, 1.2, 1] }}
                  transition={{ repeat: Infinity, duration: 1, delay: 0.4 }}
                  className="w-1.5 h-1.5 bg-muted-foreground rounded-full"
                />
              </div>
            </motion.div>
          )}
          <div ref={scrollRef} />
        </div>
      </ScrollArea>

      {/* Input Area */}
      <footer className="p-4 border-t bg-background shrink-0">
        <div className="flex items-center gap-2 bg-secondary/50 rounded-full px-4 py-1 border border-border focus-within:border-primary/50 transition-colors">
          <Button variant="ghost" size="icon" className="rounded-full text-muted-foreground shrink-0">
            <Smile className="w-5 h-5" />
          </Button>
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder="Xabar yozing..."
            className="border-none bg-transparent focus-visible:ring-0 focus-visible:ring-offset-0 px-0 h-10"
          />
          <Button variant="ghost" size="icon" className="rounded-full text-muted-foreground shrink-0">
            <Paperclip className="w-5 h-5" />
          </Button>
          <Button
            onClick={handleSend}
            disabled={!input.trim() || isLoading}
            size="icon"
            className="rounded-full bg-primary hover:bg-primary/90 text-white shrink-0 w-8 h-8 ml-1"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
        <p className="text-[10px] text-center text-muted-foreground mt-2">
          {persona === "jasmina" ? "Jasmina sizni kutmoqda..." : "Abdulloh sizni kutmoqda..."}
        </p>
      </footer>
    </div>
  );
}


