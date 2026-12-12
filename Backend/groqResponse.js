import Groq from "groq-sdk";
import dotenv from "dotenv";
dotenv.config();

let conversationHistory = [];

const tools = [
  {
    type: "function",
    function: {
      name: "google_search",
      description: "Search something on Google",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" }
        },
        required: ["query"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "youtube_search",
      description: "Search for a video on youtube",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" }
        },
        required: ["query"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "youtube_play",
      description: "Play a song or video on Youtube",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" }
        },
        required: ["query"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "open_app",
      description: "Open calculator, instagram, or facebook only. For youtube use youtube_search or youtube_play tools.",
      parameters: {
        type: "object",
        properties: {
          app_name: {
            type: "string",
            enum: ["calculator", "instagram", "facebook"]
          }
        },
        required: ["app_name"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "weather_show",
      description: "Show weather for a city",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" }
        },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_datetime",
      description: "Get current time, date, day or month",
      parameters: {
        type: "object",
        properties: {
          info_type: {
            type: "string",
            enum: ["time", "date", "day", "month"]
          }
        },
        required: ["info_type"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "general_response",
      description: "For general knowledge questions, greetings, or anything that doesn't need other tools",
      parameters: {
        type: "object",
        properties: {
          answer: {
            type: "string",
            description: "Direct answer to the user's question"
          }
        },
        required: ["answer"]
      }
    }
  }
];

const buildToolResult = (toolName, toolArgs) => {
  switch (toolName) {
    case "google_search":
      return {
        type: "google-search",
        query: toolArgs.query,
        response: `Searching Google for ${toolArgs.query}`
      };
    case "youtube_search":
      return {
        type: "youtube-search",
        query: toolArgs.query,
        response: `Searching YouTube for ${toolArgs.query}`
      };
    case "youtube_play":
      return {
        type: "youtube-play",
        query: toolArgs.query,
        response: `Playing ${toolArgs.query} on YouTube`
      };
    case "open_app":
      return {
        type: `${toolArgs.app_name}-open`,
        response: `Opening ${toolArgs.app_name}`
      };
    case "weather_show":
      return {
        type: "weather-show",
        query: toolArgs.query || "",
        response: `Showing weather`
      };
    case "get_datetime": {
      const now = new Date();
      const map = {
        time:  { type: "get-time",  val: now.toLocaleTimeString() },
        date:  { type: "get-date",  val: now.toLocaleDateString() },
        day:   { type: "get-day",   val: now.toLocaleDateString("en-US", { weekday: "long" }) },
        month: { type: "get-month", val: now.toLocaleString("en-US", { month: "long" }) }
      };
      const r = map[toolArgs.info_type];
      return { type: r.type, response: `It is ${r.val}` };
     }
     case "general_response":
      return {
        type: "general",
        response: toolArgs.answer
      };
     default:
      return { type: "general", response: "I am not sure about that." };
  }
};

const groqResponse = async (
  command,
  assistantName = "Assistant",
  userName = "Creator",
  stream = false
) => {
   try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      throw new Error("Missing GROQ_API_KEY in .env file");
    }

    const groq = new Groq({ apiKey });
    const MODEL = "openai/gpt-oss-20b" ; 

    const systemPrompt = `You are a voice-enabled assistant named ${assistantName} created by ${userName}.

 STRICT RULES:
 1. ALWAYS use tools for actions — NEVER answer in text for these:
   - Searching Google → google_search tool
   - YouTube search → youtube_search tool
   - Playing songs/videos → youtube_play tool
   - Opening apps → open_app tool
   - Weather → weather_show tool
   - Time/Date/Day/Month → get_datetime tool
   - General questions → general_response tool

2. Call only ONE tool at a time.

3. Never use special characters, formatting, or broken words in responses.

If someone asks who created you, say ${userName}.`;

 
    // --- NORMAL MODE ---
    conversationHistory.push({ role: "user", content: command });
    if (conversationHistory.length > 10)
      conversationHistory = conversationHistory.slice(-10);

    const resp = await groq.chat.completions.create({
      model: MODEL,
      stream: false,
      tools: tools,
      tool_choice: "required",
      messages: [
        { role: "system", content: systemPrompt },
        ...conversationHistory,
      ],
    });

    const assistantMessage = resp.choices[0]?.message;

    if (assistantMessage?.tool_calls?.length > 0) {
      const toolCall = assistantMessage.tool_calls[0];
      const toolName = toolCall.function.name;
      const toolArgs = JSON.parse(toolCall.function.arguments);
      const toolResult = buildToolResult(toolName, toolArgs);

      conversationHistory.push({ role: "assistant", content: toolResult.response });

      return {
        type: toolResult.type,
        userInput: toolArgs.query || toolArgs.city || "",
        response: toolResult.response
      };
    }

    return { type: "general", userInput: command, response: "I did not understand that." };

  } catch (err) {
    console.error("Groq Error:", err);

    if (err?.status === 429) {
      return {
        type: "error",
        response: "Groq API rate limit reached. Please wait a few seconds.",
      };
    }

    return {
      type: "error",
      response: err?.message || "Connection issue with Groq.",
    };
  }
};

export default groqResponse;
