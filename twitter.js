const express = require('express')
const path = require('path')
const app = express()
const {open} = require('sqlite')
const sqlite3 = require('sqlite3')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
app.use(express.json())
let db = null
const dbPath = path.join(__dirname, 'twitterClone.db')
const intializeDBANDServer = async () => {
  try {
    db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    })
    app.listen(3000, () => {
      console.log('Server running at http://localhost:3000')
    })
  } catch (e) {
    console.log(`Database Error ${e}`)
    process.exit(1)
  }
}

intializeDBANDServer()

//MIDDLEWARE FUNCTION
const middlewarefunction = (request, response, next) => {
  const authHeader = request.headers['authorization']
  let jwtToken
  if (authHeader !== undefined) {
    jwtToken = authHeader.split(' ')[1]
  }
  if (jwtToken === undefined) {
    response.status(401)
    response.send('Invalid JWT Token')
  } else {
    jwt.verify(jwtToken, 'pavan', async (error, payload) => {
      if (error) {
        response.status(401)
        response.send('Invalid JWT Token')
      } else {
        request.username = payload.username
        next()
      }
    })
  }
}

//API1 REGISTER
app.post('/register/', async (request, response) => {
  const {username, password, name, gender} = request.body
  const searchuserquery = `select * from user where username='${username}'`
  const dbUser = await db.get(searchuserquery)
  if (dbUser === undefined) {
    if (password.length < 6) {
      response.status(400)
      response.send('Password is too short')
    } else {
      const hashedPassword = await bcrypt.hash(password, 10)
      const registeruserquery = `insert into user (username,password,name,gender) values ('${username}','${hashedPassword}','${name}','${gender}')`
      db.run(registeruserquery)
      response.status(200)
      response.send('User created successfully')
    }
  } else {
    response.status(400)
    response.send('User already exists')
  }
})

//API2 LOGIN
app.post('/login/', async (request, response) => {
  const {username, password} = request.body
  const searchuserquery = `select * from user where username='${username}'`
  const loginUser = await db.get(searchuserquery)
  if (loginUser === undefined) {
    response.status(400)
    response.send('Invalid user')
  } else {
    const isPasswordMatched = await bcrypt.compare(password, loginUser.password)
    if (isPasswordMatched === true) {
      const payload = {username: username}
      const jwtToken = jwt.sign(payload, 'pavan')
      response.send({jwtToken: jwtToken})
    } else {
      response.status(400)
      response.send('Invalid password')
    }
  }
})

//API3
app.get('/user/tweets/feed/', middlewarefunction, async (request, response) => {
  let {username} = request
  const getuseridquery = `select user_id from user where username='${username}';`
  const userId = await db.get(getuseridquery)
  if (!userId) {
    response.status(404)
    response.body('User not found')
  }
  // const getfollowinguserid = `select follower_user_id,following_user_id from follower where follower_user_id=${userId.user_id}`

  // const followingdata = await db.all(getfollowinguserid)
  // response.send(followingdata)

  const tweetlistquery = `SELECT 
  u.username,
  t.tweet,
  t.date_time AS dateTime
FROM follower f
JOIN tweet t ON t.user_id = f.following_user_id
JOIN user u  ON u.user_id = t.user_id
WHERE f.follower_user_id = ${userId.user_id}
ORDER BY t.date_time DESC
LIMIT 4;
`
  const tweetlist = await db.all(tweetlistquery)
  response.status(200)
  response.send(tweetlist)
})

//API4
app.get('/user/following/', middlewarefunction, async (request, response) => {
  let {username} = request
  const getuseridquery = `select user_id from user where username='${username}';`
  const userId = await db.get(getuseridquery)
  const followinglistquery = `SELECT
   u.name
   FROM follower f JOIN user u ON u.user_id=f.following_user_id
   WHERE f.follower_user_id=${userId.user_id}`
  const followlist = await db.all(followinglistquery)
  response.status(200)
  response.send(followlist)
})

//API5
app.get('/user/followers/', middlewarefunction, async (request, response) => {
  let {username} = request
  const getuseridquery = `select user_id from user where username='${username}';`
  const userId = await db.get(getuseridquery)
  const followersquery = `SELECT 
  u.name FROM follower f JOIN user u ON u.user_id=f.follower_user_id
  WHERE f.following_user_id=${userId.user_id}`
  const followerlist = await db.all(followersquery)
  response.status(200)
  response.send(followerlist)
})

//API6
app.get('/tweets/:tweetId/', middlewarefunction, async (request, response) => {
  let {username} = request
  const {tweetId} = request.params
  const getuseridquery = `select user_id from user where username='${username}';`
  const userId = await db.get(getuseridquery)
  const allowedquery = `SELECT t.tweet_id FROM tweet t 
  JOIN follower f ON f.following_user_id=t.user_id
  WHERE f.follower_user_id = ${userId.user_id} AND t.tweet_id==${tweetId}`
  const allowed = await db.get(allowedquery)
  if (!allowed) {
    return response.status(401).send('Invalid Request')
  }
  const tweetquery = `
  SELECT t.tweet,
  COUNT(DISTINCT l.like_id) AS likes,
  COUNT(DISTINCT r.reply_id) AS replies,
  t.date_time AS dateTime
  FROM tweet t
  LEFT JOIN like l ON l.tweet_id=t.tweet_id
  LEFT JOIN reply r ON r.tweet_id=t.tweet_id
  WHERE t.tweet_id=${tweetId}
  GROUP BY t.tweet_id
  `
  const tweetbyid = await db.get(tweetquery)
  response.status(200)
  response.send(tweetbyid)
})

//API7
app.get(
  '/tweets/:tweetId/likes',
  middlewarefunction,
  async (request, response) => {
    let {username} = request
    const {tweetId} = request.params
    const getuseridquery = `select user_id from user where username='${username}';`
    const userId = await db.get(getuseridquery)
    const allowedquery = `SELECT t.tweet_id FROM tweet t 
  JOIN follower f ON f.following_user_id=t.user_id
  WHERE f.follower_user_id = ${userId.user_id} AND t.tweet_id==${tweetId}`
    const allowed = await db.get(allowedquery)
    if (!allowed) {
      return response.status(401).send('Invalid Request')
    }
    const likedquery = `SELECT 
  u.username
  FROM like l
  JOIN user u ON l.user_id=u.user_id
  WHERE l.tweet_id=${tweetId}
  `
    const liked = await db.all(likedquery)
    response.json({likes: liked.map(x => x.username)})
  },
)

//API8
app.get(
  '/tweets/:tweetId/replies/',
  middlewarefunction,
  async (request, response) => {
    let {username} = request
    const {tweetId} = request.params
    const getuseridquery = `select user_id from user where username='${username}';`
    const userId = await db.get(getuseridquery)
    const allowedquery = `SELECT t.tweet_id FROM tweet t 
  JOIN follower f ON f.following_user_id=t.user_id
  WHERE f.follower_user_id = ${userId.user_id} AND t.tweet_id==${tweetId}`
    const allowed = await db.get(allowedquery)
    if (!allowed) {
      return response.status(401).send('Invalid Request')
    }
    const replyquery = `
    SELECT 
  u.name,
  r.reply
  FROM reply r
  JOIN user u ON r.user_id=u.user_id
  WHERE r.tweet_id=${tweetId}
    `
    const replies = await db.all(replyquery)
    response.json({replies})
  },
)

//API9
app.get('/user/tweets/', middlewarefunction, async (request, response) => {
  let {username} = request
  const getuseridquery = `select user_id from user where username='${username}';`
  const userId = await db.get(getuseridquery)
  const tweetsofuserquery = `
    SELECT
     t.tweet,
     COUNT(DISTINCT l.like_id) AS likes,
     COUNT(DISTINCT r.reply_id) AS replies,
     t.date_time AS dateTime
     FROM tweet t 
     LEFT JOIN reply r ON t.tweet_id=r.tweet_id
     LEFT JOIN like l ON t.tweet_id=l.tweet_id
     WHERE t.user_id=${userId.user_id}
     GROUP BY t.tweet_id
     ORDER BY t.date_time DESC
    `
  const tweetsofuser = await db.all(tweetsofuserquery)
  response.status(200)
  response.send(tweetsofuser)
})

//API10
app.post('/user/tweets/', middlewarefunction, async (request, response) => {
  let {username} = request
  const {tweet} = request.body
  const getuseridquery = `select user_id from user where username='${username}';`
  const userId = await db.get(getuseridquery)

  const posttweetquery = `
  INSERT INTO tweet (tweet, user_id, date_time)
    VALUES (?, ?, DATETIME('now'));`
  const posttweet = await db.run(posttweetquery, [tweet, userId.user_id])
  response.status(200)
  response.send('Created a Tweet')
})

//API11
app.delete(
  '/tweets/:tweetId/',
  middlewarefunction,
  async (request, response) => {
    let {username} = request
    const {tweetId} = request.params
    const getuseridquery = `select user_id from user where username='${username}';`
    const userId = await db.get(getuseridquery)

    const checktweetisusersornotquery = `
   SELECT tweet_id
    FROM tweet
    WHERE tweet_id = ${tweetId}
      AND user_id = ${userId.user_id};`

    const checktweetisusersornot = await db.get(checktweetisusersornotquery)

    if (!checktweetisusersornot) {
      return response.status(401).send('Invalid Request')
    }

    const deletetweetquery = `
      DELETE FROM tweet WHERE tweet_id=${tweetId}`
    const rundeletequery = await db.run(deletetweetquery)
    return response.status(200).send('Tweet Removed')
  },
)

module.exports = app
